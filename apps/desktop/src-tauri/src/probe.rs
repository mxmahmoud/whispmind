//! Checks that an address typed by the user is a Whispmind server before it is saved.

use std::future::Future;
use std::time::Duration;

use serde::{Deserialize, Serialize};

/// Why a server can't be used. The launcher turns `code` into a sentence in the user's language.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProbeError {
    pub code: &'static str,
    pub detail: Option<String>,
}

impl ProbeError {
    fn new(code: &'static str, detail: impl Into<Option<String>>) -> Self {
        Self { code, detail: detail.into() }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProbeOk {
    /// The server's origin, as it will be saved and opened.
    pub url: String,
    pub version: Option<String>,
    /// http:// to a machine that isn't this one: passwords would travel unencrypted.
    pub insecure: bool,
    /// The app's own list of authorities doesn't confirm the server's certificate. Android's web view, which knows
    /// those of the device, decides each time the server is opened.
    pub unverified: bool,
}

#[derive(Deserialize)]
struct Health {
    ok: bool,
    version: Option<String>,
}

/// "notes.example.org/" → "https://notes.example.org". Only the origin is kept: Whispmind is served at the root.
pub fn normalize_url(input: &str) -> Result<url::Url, ProbeError> {
    let s = input.trim();
    if s.is_empty() {
        return Err(ProbeError::new("invalid_url", None));
    }
    let with_scheme = if s.contains("://") { s.to_string() } else { format!("https://{s}") };
    let u = url::Url::parse(&with_scheme).map_err(|e| ProbeError::new("invalid_url", e.to_string()))?;
    if u.scheme() != "https" && u.scheme() != "http" {
        return Err(ProbeError::new("invalid_url", format!("scheme {}", u.scheme())));
    }
    if u.host_str().is_none_or(str::is_empty) {
        return Err(ProbeError::new("invalid_url", None));
    }
    let origin = u.origin().ascii_serialization();
    url::Url::parse(&origin).map_err(|e| ProbeError::new("invalid_url", e.to_string()))
}

fn is_local(u: &url::Url) -> bool {
    match u.host() {
        Some(url::Host::Domain(d)) => d == "localhost" || d.ends_with(".localhost"),
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
}

/// Origin without the trailing slash `Url` adds.
pub fn origin_string(u: &url::Url) -> String {
    u.origin().ascii_serialization()
}

/// Whether an answer counts only when the server's certificate is one the app trusts.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Certificate {
    Checked,
    Unchecked,
}

/// Without a scheme, https is tried first, then http (a server on the local network often has no certificate).
/// A server that doesn't answer at all isn't tried twice: that would double the wait.
pub async fn probe(input: &str) -> Result<ProbeOk, ProbeError> {
    probe_with(input, cfg!(target_os = "android"), probe_url).await
}

/// `probe`, with the way to `ask` a server. `ask_again`: after a certificate error, ask once more without checking it.
async fn probe_with<F, A>(input: &str, ask_again: bool, ask: F) -> Result<ProbeOk, ProbeError>
where
    F: Fn(url::Url, Certificate) -> A,
    A: Future<Output = Result<ProbeOk, ProbeError>>,
{
    let base = normalize_url(input)?;
    let first = match ask(base.clone(), Certificate::Checked).await {
        Ok(ok) => return Ok(ok),
        Err(e) => e,
    };
    if ask_again && first.code == "tls" && base.scheme() == "https" {
        if let Ok(ok) = ask(base, Certificate::Unchecked).await {
            return Ok(ok);
        }
    }
    if !input.contains("://") && matches!(first.code, "unreachable" | "tls") {
        let http = normalize_url(&format!("http://{}", input.trim()))?;
        return ask(http, Certificate::Checked).await.map_err(|_| first);
    }
    Err(first)
}

async fn probe_url(base: url::Url, certificate: Certificate) -> Result<ProbeOk, ProbeError> {
    let health = base.join("/api/health").map_err(|e| ProbeError::new("invalid_url", e.to_string()))?;
    let mut client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent(concat!("Whispmind-Desktop/", env!("WHISPMIND_DESKTOP_VERSION")));
    if certificate == Certificate::Unchecked {
        // Only to learn that Whispmind answers here, so that a server with a certificate of one's own authority can be
        // added on Android. Nothing secret is sent, no redirect is followed and nothing of the answer is kept: every
        // page is loaded by the web view, which checks the certificate with Android's authorities.
        client = client.danger_accept_invalid_certs(true).redirect(reqwest::redirect::Policy::none());
    }
    let client = client.build().map_err(|e| ProbeError::new("unreachable", e.to_string()))?;
    let res = client.get(health.clone()).send().await.map_err(|e| {
        let text = format!("{e:?}");
        let code = if e.is_timeout() {
            "timeout"
        } else if text.contains("certificate") || text.contains("Certificate") || text.contains("tls") {
            "tls"
        } else {
            "unreachable"
        };
        ProbeError::new(code, e.to_string())
    })?;
    if !res.status().is_success() {
        return Err(ProbeError::new("not_whispmind", format!("HTTP {}", res.status().as_u16())));
    }
    // A redirect to another address (http → https, a new domain) is followed: keep where it led.
    let landed = res.url().clone();
    let body: Health = res.json().await.map_err(|_| ProbeError::new("not_whispmind", None))?;
    if !body.ok {
        return Err(ProbeError::new("not_whispmind", None));
    }
    if certificate == Certificate::Unchecked {
        return Ok(ProbeOk { url: origin_string(&base), version: None, insecure: false, unverified: true });
    }
    let insecure = landed.scheme() == "http" && !is_local(&landed);
    Ok(ProbeOk { url: origin_string(&landed), version: body.version, insecure, unverified: false })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_addresses() {
        let n = |s: &str| normalize_url(s).map(|u| origin_string(&u));
        assert_eq!(n("notes.example.org").unwrap(), "https://notes.example.org");
        assert_eq!(n(" https://notes.example.org/some/page?x=1 ").unwrap(), "https://notes.example.org");
        assert_eq!(n("http://192.168.1.20:3000/").unwrap(), "http://192.168.1.20:3000");
        assert_eq!(n("HTTPS://Notes.Example.org:443").unwrap(), "https://notes.example.org");
        assert_eq!(n("").unwrap_err().code, "invalid_url");
        assert_eq!(n("ftp://x.org").unwrap_err().code, "invalid_url");
        assert_eq!(n("javascript:alert(1)").unwrap_err().code, "invalid_url");
    }

    #[test]
    fn local_addresses() {
        assert!(is_local(&url::Url::parse("http://localhost:3000").unwrap()));
        assert!(is_local(&url::Url::parse("http://127.0.0.1:3000").unwrap()));
        assert!(!is_local(&url::Url::parse("http://192.168.1.20").unwrap()));
    }

    /// A tiny HTTP server that answers every request with `body`, once per connection.
    async fn serve(body: &'static str) -> u16 {
        serve_with("200 OK", "", body).await
    }

    /// The same with another status line and more headers, each with its line end.
    async fn serve_with(status: &'static str, headers: &'static str, body: &'static str) -> u16 {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else { return };
                let mut buf = [0u8; 2048];
                let _ = sock.read(&mut buf).await;
                let res = format!(
                    "HTTP/1.1 {status}\r\n{headers}content-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
                    body.len(),
                );
                let _ = sock.write_all(res.as_bytes()).await;
            }
        });
        port
    }

    #[tokio::test]
    async fn finds_a_whispmind_server_over_http_without_a_scheme() {
        let port = serve(r#"{"ok":true,"version":"3.4.0"}"#).await;
        let ok = probe(&format!("127.0.0.1:{port}")).await.unwrap();
        assert_eq!(ok.url, format!("http://127.0.0.1:{port}"));
        assert_eq!(ok.version.as_deref(), Some("3.4.0"));
        assert!(!ok.insecure);
        assert!(!ok.unverified);
    }

    #[tokio::test]
    async fn refuses_another_server() {
        let port = serve(r#"<html>hello</html>"#).await;
        assert_eq!(probe(&format!("http://127.0.0.1:{port}")).await.unwrap_err().code, "not_whispmind");
        let port = serve(r#"{"ok":false}"#).await;
        assert_eq!(probe(&format!("http://127.0.0.1:{port}")).await.unwrap_err().code, "not_whispmind");
    }

    #[tokio::test]
    async fn unreachable_server() {
        let e = probe("http://127.0.0.1:9").await.unwrap_err();
        assert_eq!(e.code, "unreachable");
    }

    fn found(url: &str) -> Result<ProbeOk, ProbeError> {
        Ok(ProbeOk { url: url.into(), version: None, insecure: false, unverified: false })
    }

    fn failed(code: &'static str) -> Result<ProbeOk, ProbeError> {
        Err(ProbeError::new(code, None))
    }

    /// Runs `probe_with` on servers that give `answers` in turn. Returns what came out, and what was asked.
    async fn asked(
        input: &str,
        ask_again: bool,
        answers: Vec<Result<ProbeOk, ProbeError>>,
    ) -> (Result<ProbeOk, ProbeError>, Vec<(String, Certificate)>) {
        let calls = std::cell::RefCell::new(Vec::new());
        let answers = std::cell::RefCell::new(answers.into_iter());
        let result = probe_with(input, ask_again, |url, certificate| {
            calls.borrow_mut().push((origin_string(&url), certificate));
            let answer = answers.borrow_mut().next().expect("asked more often than expected");
            async move { answer }
        })
        .await;
        (result, calls.into_inner())
    }

    const HTTPS: &str = "https://notes.example.org";
    const HTTP: &str = "http://notes.example.org";

    #[tokio::test]
    async fn asks_again_without_checking_only_on_android_and_only_after_a_certificate_error() {
        let (result, calls) = asked(HTTPS, false, vec![failed("tls")]).await;
        assert_eq!(result, failed("tls"));
        assert_eq!(calls, [(HTTPS.into(), Certificate::Checked)]);
        for code in ["timeout", "unreachable", "not_whispmind"] {
            let (result, calls) = asked(HTTPS, true, vec![failed(code)]).await;
            assert_eq!(result, failed(code));
            assert_eq!(calls, [(HTTPS.into(), Certificate::Checked)]);
        }
        let (result, calls) = asked(HTTPS, true, vec![found(HTTPS)]).await;
        assert_eq!(result, found(HTTPS));
        assert_eq!(calls, [(HTTPS.into(), Certificate::Checked)]);
    }

    #[tokio::test]
    async fn a_certificate_the_app_cannot_confirm_is_marked() {
        let marked = Ok(ProbeOk { url: HTTPS.into(), version: None, insecure: false, unverified: true });
        let (result, calls) = asked(HTTPS, true, vec![failed("tls"), marked.clone()]).await;
        assert_eq!(result, marked);
        assert_eq!(calls, [(HTTPS.into(), Certificate::Checked), (HTTPS.into(), Certificate::Unchecked)]);
    }

    #[tokio::test]
    async fn the_first_error_stays_when_the_second_question_fails_too() {
        let (result, calls) = asked(HTTPS, true, vec![failed("tls"), failed("not_whispmind")]).await;
        assert_eq!(result, failed("tls"));
        assert_eq!(calls.len(), 2);
    }

    #[tokio::test]
    async fn https_is_tried_unchecked_before_http() {
        let (result, calls) = asked("notes.example.org", true, vec![failed("tls"), failed("not_whispmind"), found(HTTP)]).await;
        assert_eq!(result, found(HTTP));
        assert_eq!(
            calls,
            [(HTTPS.into(), Certificate::Checked), (HTTPS.into(), Certificate::Unchecked), (HTTP.into(), Certificate::Checked)]
        );
    }

    #[tokio::test]
    async fn an_http_address_is_never_asked_unchecked() {
        // Plain HTTP can still end in a certificate error, where it leads on to HTTPS.
        let (result, calls) = asked(HTTP, true, vec![failed("tls")]).await;
        assert_eq!(result, failed("tls"));
        assert_eq!(calls, [(HTTP.into(), Certificate::Checked)]);
    }

    #[tokio::test]
    async fn keeps_nothing_of_an_unchecked_answer_but_that_it_came() {
        let port = serve(r#"{"ok":true,"version":"3.4.0"}"#).await;
        let url = format!("http://127.0.0.1:{port}");
        let ok = probe_url(normalize_url(&url).unwrap(), Certificate::Unchecked).await.unwrap();
        assert_eq!(ok, ProbeOk { url, version: None, insecure: false, unverified: true });
    }

    #[tokio::test]
    async fn follows_no_redirect_unchecked() {
        let there = serve(r#"{"ok":true}"#).await;
        let location: &'static str = format!("location: http://127.0.0.1:{there}/api/health\r\n").leak();
        let port = serve_with("302 Found", location, "").await;
        let base = normalize_url(&format!("http://127.0.0.1:{port}")).unwrap();
        assert_eq!(probe_url(base.clone(), Certificate::Unchecked).await.unwrap_err().code, "not_whispmind");
        // Checked, a redirect is followed, and the address it led to is kept.
        assert_eq!(probe_url(base, Certificate::Checked).await.unwrap().url, format!("http://127.0.0.1:{there}"));
    }
}
