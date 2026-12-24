//! Checks that an address typed by the user is a Whispmind server before it is saved.

use std::error::Error;
use std::future::Future;
use std::time::Duration;

use rustls::CertificateError;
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
    /// those of the device, decides each time the server is opened. Whether Whispmind answers there isn't known.
    pub unverified: bool,
    /// A redirect led to another host than the one typed: `url` is an address nobody typed. Whoever is on the way of a
    /// request over http can answer it with such a redirect.
    pub moved: bool,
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

/// Whether two addresses name the same host, whatever the scheme and the port. `Url` has already put both names in
/// small letters and in their ASCII form (xn--…). A dot at the end only says that a name is complete.
fn same_host(a: &url::Url, b: &url::Url) -> bool {
    fn name(u: &url::Url) -> Option<&str> {
        u.host_str().map(|host| host.strip_suffix('.').unwrap_or(host))
    }
    name(a) == name(b)
}

/// Why asking a server failed.
struct Failure {
    /// `tls` only when the server showed a certificate and it was refused.
    error: ProbeError,
    /// The server's certificate comes from an authority this app doesn't know.
    unknown_issuer: bool,
}

impl From<ProbeError> for Failure {
    fn from(error: ProbeError) -> Self {
        Self { error, unknown_issuer: false }
    }
}

/// Without a scheme, https is tried first, then http (a server on the local network often has no certificate), but
/// only when https can't be reached or isn't spoken there. After a refused certificate http isn't tried: whoever is on
/// the way could show a bad one so that the password travels unencrypted.
/// A server that doesn't answer at all isn't tried twice: that would double the wait.
pub async fn probe(input: &str) -> Result<ProbeOk, ProbeError> {
    probe_with(input, cfg!(target_os = "android"), probe_url).await
}

/// `probe` once more, just before an address is saved. `shown` is the one an earlier check gave. When the server leads
/// to another one by now, nobody has seen that address: it is the error `moved`, and the next check shows it.
pub async fn probe_again(shown: &str) -> Result<ProbeOk, ProbeError> {
    let ok = probe(shown).await?;
    if ok.url != shown {
        return Err(ProbeError::new("moved", ok.url));
    }
    Ok(ok)
}

/// `probe`, with the way to `ask` a server. `device_decides`: the device may know authorities this app doesn't, those
/// its owner added among them, and its web view checks every page with them. A server whose certificate comes from an
/// authority the app doesn't know is then left to the web view, without knowing whether Whispmind answers there.
async fn probe_with<F, A>(input: &str, device_decides: bool, ask: F) -> Result<ProbeOk, ProbeError>
where
    F: Fn(url::Url) -> A,
    A: Future<Output = Result<ProbeOk, Failure>>,
{
    let base = normalize_url(input)?;
    let first = match ask(base.clone()).await {
        Ok(ok) => return Ok(ok),
        Err(failure) => failure,
    };
    if device_decides && first.unknown_issuer && base.scheme() == "https" {
        return Ok(ProbeOk { url: origin_string(&base), version: None, insecure: false, unverified: true, moved: false });
    }
    if !input.contains("://") && first.error.code == "unreachable" {
        let http = normalize_url(&format!("http://{}", input.trim()))?;
        return ask(http).await.map_err(|_| first.error);
    }
    Err(first.error)
}

/// What was wrong with a certificate that was refused.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Refused {
    /// It comes from an authority this app doesn't know.
    UnknownIssuer,
    /// Any other fault (expired, another name, a bad signature): the device's web view would refuse it too.
    Faulty,
}

/// Whether a request failed because the server's certificate was refused, and why. `None` for every other error, such
/// as that of a server that doesn't speak TLS.
fn refused_certificate(error: &(dyn Error + 'static)) -> Option<Refused> {
    let mut next = Some(error);
    while let Some(e) = next {
        if let Some(tls) = e.downcast_ref::<rustls::Error>() {
            let rustls::Error::InvalidCertificate(fault) = tls else { return None };
            let unknown_issuer = match fault {
                CertificateError::UnknownIssuer => true,
                // A certificate that signed itself and is marked as an authority, without which Android doesn't
                // install it. The TLS library has no variant for it: it passes on the error of the library below.
                CertificateError::Other(below) => format!("{:?}", below.0) == "CaUsedAsEndEntity",
                _ => false,
            };
            return Some(if unknown_issuer { Refused::UnknownIssuer } else { Refused::Faulty });
        }
        // The source of an io::Error is not the error it holds, but that one's source.
        next = match e.downcast_ref::<std::io::Error>() {
            Some(io) => io.get_ref().map(|held| held as _),
            None => e.source(),
        };
    }
    None
}

async fn probe_url(base: url::Url) -> Result<ProbeOk, Failure> {
    let health = base.join("/api/health").map_err(|e| ProbeError::new("invalid_url", e.to_string()))?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent(concat!("Whispmind-Desktop/", env!("WHISPMIND_DESKTOP_VERSION")))
        .build()
        .map_err(|e| ProbeError::new("unreachable", e.to_string()))?;
    let res = client.get(health.clone()).send().await.map_err(|e| {
        let refused = refused_certificate(&e);
        let code = match refused {
            Some(_) => "tls",
            None if e.is_timeout() => "timeout",
            None => "unreachable",
        };
        Failure { error: ProbeError::new(code, e.to_string()), unknown_issuer: refused == Some(Refused::UnknownIssuer) }
    })?;
    if !res.status().is_success() {
        return Err(ProbeError::new("not_whispmind", format!("HTTP {}", res.status().as_u16())).into());
    }
    // A redirect to another address (http → https, a new domain) is followed: keep where it led.
    let landed = res.url().clone();
    let body: Health = res.json().await.map_err(|_| ProbeError::new("not_whispmind", None))?;
    if !body.ok {
        return Err(ProbeError::new("not_whispmind", None).into());
    }
    Ok(answered(&base, &landed, body.version))
}

/// A Whispmind server that answered at `landed` when `asked` was asked.
fn answered(asked: &url::Url, landed: &url::Url, version: Option<String>) -> ProbeOk {
    ProbeOk {
        url: origin_string(landed),
        version,
        insecure: landed.scheme() == "http" && !is_local(landed),
        unverified: false,
        moved: !same_host(asked, landed),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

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

    fn found(url: &str) -> Result<ProbeOk, Failure> {
        Ok(ProbeOk { url: url.into(), version: None, insecure: false, unverified: false, moved: false })
    }

    fn failed(code: &'static str) -> Result<ProbeOk, Failure> {
        Err(ProbeError::new(code, None).into())
    }

    fn from_an_unknown_issuer() -> Result<ProbeOk, Failure> {
        Err(Failure { error: ProbeError::new("tls", None), unknown_issuer: true })
    }

    /// Runs `probe_with` on servers that give `answers` in turn. Returns what came out, and what was asked.
    async fn asked(input: &str, android: bool, answers: Vec<Result<ProbeOk, Failure>>) -> (Result<ProbeOk, &'static str>, Vec<String>) {
        let calls = std::cell::RefCell::new(Vec::new());
        let answers = std::cell::RefCell::new(answers.into_iter());
        let result = probe_with(input, android, |url| {
            calls.borrow_mut().push(origin_string(&url));
            let answer = answers.borrow_mut().next().expect("asked more often than expected");
            async move { answer }
        })
        .await;
        (result.map_err(|e| e.code), calls.into_inner())
    }

    fn unverified(url: &str) -> ProbeOk {
        ProbeOk { url: url.into(), version: None, insecure: false, unverified: true, moved: false }
    }

    const HTTPS: &str = "https://notes.example.org";
    const HTTP: &str = "http://notes.example.org";

    #[tokio::test]
    async fn an_unknown_issuer_is_left_to_the_web_view_on_android_only() {
        let (result, calls) = asked("https://notes.example.org/some/page", true, vec![from_an_unknown_issuer()]).await;
        assert_eq!(result, Ok(unverified(HTTPS)));
        assert_eq!(calls, [HTTPS]);
        let (result, calls) = asked(HTTPS, false, vec![from_an_unknown_issuer()]).await;
        assert_eq!(result, Err("tls"));
        assert_eq!(calls, [HTTPS]);
    }

    #[tokio::test]
    async fn an_unknown_issuer_is_never_asked_over_http() {
        let (result, calls) = asked("notes.example.org", true, vec![from_an_unknown_issuer()]).await;
        assert_eq!(result, Ok(unverified(HTTPS)));
        assert_eq!(calls, [HTTPS]);
        // A computer has no web view to leave it to: there it is an error, as after any refused certificate.
        let (result, calls) = asked("notes.example.org", false, vec![from_an_unknown_issuer()]).await;
        assert_eq!(result, Err("tls"));
        assert_eq!(calls, [HTTPS]);
    }

    #[tokio::test]
    async fn any_other_error_is_never_unverified() {
        for android in [false, true] {
            // "tls": an expired certificate, one for another name, a bad signature. A handshake that fails without a refused
            // certificate gives "unreachable".
            for code in ["tls", "timeout", "unreachable", "not_whispmind"] {
                let (result, calls) = asked(HTTPS, android, vec![failed(code)]).await;
                assert_eq!(result, Err(code));
                assert_eq!(calls, [HTTPS]);
            }
        }
    }

    #[tokio::test]
    async fn without_a_scheme_a_refused_certificate_is_never_followed_by_http() {
        for android in [false, true] {
            let (result, calls) = asked("notes.example.org", android, vec![failed("tls")]).await;
            assert_eq!(result, Err("tls"));
            assert_eq!(calls, [HTTPS]);
        }
    }

    #[tokio::test]
    async fn without_a_scheme_http_comes_only_where_https_is_not_there() {
        for android in [false, true] {
            let (result, calls) = asked("notes.example.org", android, vec![failed("unreachable"), found(HTTP)]).await;
            assert_eq!(result.unwrap().url, HTTP);
            assert_eq!(calls, [HTTPS, HTTP]);
            let (result, _) = asked("notes.example.org", android, vec![failed("unreachable"), failed("not_whispmind")]).await;
            assert_eq!(result, Err("unreachable"));
            for code in ["timeout", "not_whispmind"] {
                let (result, calls) = asked("notes.example.org", android, vec![failed(code)]).await;
                assert_eq!(result, Err(code));
                assert_eq!(calls, [HTTPS]);
            }
        }
    }

    #[tokio::test]
    async fn an_http_address_is_never_unverified() {
        // Plain HTTP can still end in a certificate error, where it leads on to HTTPS.
        let (result, calls) = asked(HTTP, true, vec![from_an_unknown_issuer()]).await;
        assert_eq!(result, Err("tls"));
        assert_eq!(calls, [HTTP]);
    }

    #[tokio::test]
    async fn keeps_the_address_a_redirect_leads_to() {
        let there = serve(r#"{"ok":true}"#).await;
        let location: &'static str = format!("location: http://127.0.0.1:{there}/api/health\r\n").leak();
        let port = serve_with("302 Found", location, "").await;
        let ok = probe(&format!("http://127.0.0.1:{port}")).await.unwrap();
        // The same host at another port: not a move.
        assert_eq!((ok.url, ok.moved), (format!("http://127.0.0.1:{there}"), false));
    }

    /// A Whispmind server, and one that leads to it under another host's name. Returns the addresses of both.
    async fn led_elsewhere() -> (String, String) {
        let there = format!("http://localhost:{}", serve(r#"{"ok":true}"#).await);
        let location: &'static str = format!("location: {there}/api/health\r\n").leak();
        (format!("127.0.0.1:{}", serve_with("302 Found", location, "").await), there)
    }

    #[tokio::test]
    async fn says_when_a_redirect_leads_to_another_host() {
        let (typed, there) = led_elsewhere().await;
        for typed in [typed.clone(), format!("http://{typed}")] {
            let ok = probe(&typed).await.unwrap();
            assert_eq!((ok.url.as_str(), ok.moved), (there.as_str(), true), "{typed}");
        }
    }

    #[tokio::test]
    async fn saves_only_the_address_an_earlier_check_gave() {
        let (typed, there) = led_elsewhere().await;
        let e = probe_again(&format!("http://{typed}")).await.unwrap_err();
        assert_eq!(e, ProbeError::new("moved", there.clone()));
        assert_eq!(probe_again(&there).await.unwrap().url, there);
    }

    #[test]
    fn compares_the_host_typed_with_the_one_that_answered() {
        // The address typed and the one that answered: whether it is another host, and whether it lacks encryption.
        for (typed, landed, moved, insecure) in [
            ("http://notes.example.org", "http://other.example", true, true),
            ("http://notes.example.org", "https://other.example", true, false),
            ("https://notes.example.org", "https://other.example", true, false),
            ("https://notes.example.org", "https://www.notes.example.org", true, false),
            ("http://192.168.1.20:3000", "http://192.168.1.21:3000", true, true),
            ("http://notes.example.org", "http://notes.example.org", false, true),
            ("http://notes.example.org", "https://notes.example.org", false, false),
            ("http://notes.example.org:3000", "https://notes.example.org:8443", false, false),
            ("https://notes.example.org", "http://notes.example.org", false, true),
            ("https://Notes.Example.org", "https://notes.example.org", false, false),
            ("https://Bücher.example", "https://xn--bcher-kva.example", false, false),
            ("https://notes.example.org", "https://notes.example.org.", false, false),
        ] {
            let ok = answered(&normalize_url(typed).unwrap(), &url::Url::parse(landed).unwrap(), None);
            assert_eq!((ok.moved, ok.insecure), (moved, insecure), "{typed} {landed}");
            assert_eq!(ok.url, landed);
        }
    }

    #[test]
    fn tells_a_refused_certificate_from_every_other_error() {
        use rustls::pki_types::{ServerName, UnixTime};
        use rustls::{AlertDescription, InvalidMessage, OtherError};
        use std::io;
        // As it arrives: the TLS library's error, held by one or more io::Errors.
        let told = |e: rustls::Error| {
            let held = io::Error::new(io::ErrorKind::InvalidData, e.clone());
            let results = [refused_certificate(&e), refused_certificate(&held), refused_certificate(&io::Error::other(held))];
            assert_eq!(results, [results[0]; 3], "{e:?}");
            results[0]
        };
        let day = |n: u64| UnixTime::since_unix_epoch(Duration::from_secs(n * 86_400));
        let expected = ServerName::try_from("notes.example.org").unwrap();
        assert_eq!(told(CertificateError::UnknownIssuer.into()), Some(Refused::UnknownIssuer));
        for fault in [
            CertificateError::Expired,
            CertificateError::ExpiredContext { time: day(2), not_after: day(1) },
            CertificateError::NotValidYet,
            CertificateError::NotValidYetContext { time: day(1), not_before: day(2) },
            CertificateError::NotValidForName,
            CertificateError::NotValidForNameContext { expected, presented: vec!["UnknownIssuer".into()] },
            CertificateError::BadSignature,
            CertificateError::BadEncoding,
            CertificateError::Revoked,
            CertificateError::InvalidPurpose,
            CertificateError::Other(OtherError(Arc::new(io::Error::other("UnknownIssuer CaUsedAsEndEntity")))),
        ] {
            assert_eq!(told(fault.clone().into()), Some(Refused::Faulty), "{fault:?}");
        }
        for other in [
            // A server that speaks plain HTTP at that port.
            rustls::Error::InvalidMessage(InvalidMessage::InvalidContentType),
            rustls::Error::AlertReceived(AlertDescription::UnknownCA),
            rustls::Error::General("UnknownIssuer".into()),
        ] {
            assert_eq!(told(other.clone()), None, "{other:?}");
        }
        assert_eq!(refused_certificate(&io::Error::other("UnknownIssuer")), None);
        assert_eq!(refused_certificate(&io::Error::from(io::ErrorKind::ConnectionRefused)), None);
    }

    /// One element of a certificate: its kind, its length and what it holds.
    fn der(kind: u8, parts: &[&[u8]]) -> Vec<u8> {
        let held = parts.concat();
        let length = match held.len() {
            n @ ..0x80 => vec![n as u8],
            n @ ..0x100 => vec![0x81, n as u8],
            n => vec![0x82, (n >> 8) as u8, n as u8],
        };
        [&[kind], length.as_slice(), held.as_slice()].concat()
    }

    /// A certificate for 127.0.0.1 that no authority issued, valid until the end of the year `until` (two digits).
    /// `authority`: marked as one, as the usual command for a certificate that signs itself does. Its key and its
    /// signature are empty: the check ends before it needs them.
    fn certificate(until: u8, authority: bool) -> Vec<u8> {
        const SEQUENCE: u8 = 0x30;
        let object = |id: &[u8]| der(0x06, &[id]);
        let signed_with = der(SEQUENCE, &[&object(&[0x2a, 0x86, 0x48, 0xce, 0x3d, 4, 3, 2])]);
        let key_kind = der(SEQUENCE, &[&object(&[0x2a, 0x86, 0x48, 0xce, 0x3d, 2, 1]), &object(&[0x2a, 0x86, 0x48, 0xce, 0x3d, 3, 1, 7])]);
        let empty = der(0x03, &[&[0; 66]]);
        let nobody = der(SEQUENCE, &[]);
        let valid = der(SEQUENCE, &[&der(0x17, &[b"200101000000Z"]), &der(0x17, &[format!("{until}1231235959Z").as_bytes()])]);
        let address = der(SEQUENCE, &[&der(0x87, &[&[127, 0, 0, 1]])]);
        let mut extensions = der(SEQUENCE, &[&object(&[0x55, 0x1d, 17]), &der(0x04, &[&address])]);
        if authority {
            let yes = der(0x01, &[&[0xff]]);
            extensions.extend(der(SEQUENCE, &[&object(&[0x55, 0x1d, 19]), &yes, &der(0x04, &[&der(SEQUENCE, &[&yes])])]));
        }
        let content = der(
            SEQUENCE,
            &[
                &der(0xa0, &[&der(0x02, &[&[2]])]),
                &der(0x02, &[&[1]]),
                &signed_with,
                &nobody,
                &valid,
                &nobody,
                &der(SEQUENCE, &[&key_kind, &empty]),
                &der(0xa3, &[&der(SEQUENCE, &[&extensions])]),
            ],
        );
        der(SEQUENCE, &[&content, &signed_with, &empty])
    }

    /// Stands in for the key of such a certificate: only a client that checks nothing would accept what it signs.
    #[derive(Debug)]
    struct NoKey;

    impl rustls::sign::SigningKey for NoKey {
        fn choose_scheme(&self, _: &[rustls::SignatureScheme]) -> Option<Box<dyn rustls::sign::Signer>> {
            Some(Box::new(NoKey))
        }
        fn algorithm(&self) -> rustls::SignatureAlgorithm {
            rustls::SignatureAlgorithm::ECDSA
        }
    }

    impl rustls::sign::Signer for NoKey {
        fn sign(&self, _: &[u8]) -> Result<Vec<u8>, rustls::Error> {
            Ok(vec![0; 64])
        }
        fn scheme(&self) -> rustls::SignatureScheme {
            rustls::SignatureScheme::ECDSA_NISTP256_SHA256
        }
    }

    /// A Whispmind server over TLS with this certificate, and over plain HTTP at the same port. Returns the port, and
    /// how often somebody connected.
    fn serve_tls(certificate: Vec<u8>) -> (u16, Arc<AtomicUsize>) {
        use std::io::{Read, Write};
        let key = rustls::sign::CertifiedKey::new(vec![certificate.into()], Arc::new(NoKey));
        // The one reqwest uses. Deprecated only because it has no post-quantum algorithms.
        #[allow(deprecated)]
        let provider = Arc::new(rustls::crypto::ring::default_provider());
        let config = rustls::ServerConfig::builder_with_provider(provider)
            .with_safe_default_protocol_versions()
            .unwrap()
            .with_no_client_auth()
            .with_cert_resolver(Arc::new(rustls::sign::SingleCertAndKey::from(key)));
        let config = Arc::new(config);
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let connected = Arc::new(AtomicUsize::new(0));
        let count = connected.clone();
        std::thread::spawn(move || {
            for sock in listener.incoming() {
                count.fetch_add(1, Ordering::SeqCst);
                let mut sock = sock.unwrap();
                let answer = b"HTTP/1.1 200 OK\r\ncontent-length: 11\r\nconnection: close\r\n\r\n{\"ok\":true}";
                let mut first = [0];
                if sock.peek(&mut first).is_ok() && first == *b"G" {
                    let _ = sock.read(&mut [0; 2048]);
                    let _ = sock.write_all(answer);
                    continue;
                }
                let mut tls = rustls::StreamOwned::new(rustls::ServerConnection::new(config.clone()).unwrap(), sock);
                // Only a client that does not check the certificate gets an answer.
                if tls.read(&mut [0; 2048]).is_ok() {
                    let _ = tls.write_all(answer);
                }
            }
        });
        (port, connected)
    }

    #[tokio::test]
    async fn a_server_with_a_certificate_of_ones_own_is_asked_once() {
        for authority in [false, true] {
            let (port, connected) = serve_tls(certificate(49, authority));
            let url = format!("https://127.0.0.1:{port}");
            for typed in [url.clone(), format!("127.0.0.1:{port}")] {
                connected.store(0, Ordering::SeqCst);
                assert_eq!(probe_with(&typed, true, probe_url).await.unwrap(), unverified(&url));
                assert_eq!(connected.load(Ordering::SeqCst), 1, "{typed}");
                assert_eq!(probe_with(&typed, false, probe_url).await.unwrap_err().code, "tls", "{typed}");
                assert_eq!(connected.load(Ordering::SeqCst), 2, "{typed}");
            }
        }
    }

    #[tokio::test]
    async fn an_expired_certificate_is_refused_whoever_issued_it() {
        for authority in [false, true] {
            let (port, connected) = serve_tls(certificate(21, authority));
            // Without a scheme too: http, which this server answers, is not asked.
            for typed in [format!("https://127.0.0.1:{port}"), format!("127.0.0.1:{port}")] {
                for android in [false, true] {
                    connected.store(0, Ordering::SeqCst);
                    let result = probe_with(&typed, android, probe_url).await;
                    assert_eq!(result.map_err(|e| e.code), Err("tls"), "{typed}");
                    assert_eq!(connected.load(Ordering::SeqCst), 1, "{typed}");
                }
            }
        }
    }
}
