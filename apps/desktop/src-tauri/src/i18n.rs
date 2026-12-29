//! The language of the app's own texts (menus, window titles, launcher): the system's, when Whispmind speaks it.
//! The same languages as the web app (`packages/shared/src/i18n`), English otherwise.

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    En,
    Fr,
    De,
    Es,
    It,
    Tr,
    Ar,
}

impl Lang {
    /// The language code the launcher uses ("en", "fr"…).
    pub fn code(self) -> &'static str {
        match self {
            Lang::En => "en",
            Lang::Fr => "fr",
            Lang::De => "de",
            Lang::Es => "es",
            Lang::It => "it",
            Lang::Tr => "tr",
            Lang::Ar => "ar",
        }
    }
}

/// Picks a language from a locale such as "fr-FR" or "de_AT".
fn from_locale(locale: &str) -> Lang {
    let lower = locale.to_lowercase();
    match lower.split(['-', '_']).next().unwrap_or_default() {
        "fr" => Lang::Fr,
        "de" => Lang::De,
        "es" => Lang::Es,
        "it" => Lang::It,
        "tr" => Lang::Tr,
        "ar" => Lang::Ar,
        _ => Lang::En,
    }
}

pub fn lang() -> Lang {
    sys_locale::get_locale().map_or(Lang::En, |l| from_locale(&l))
}

/// The text for the app's language, given in the order English, French, German, Spanish, Italian, Turkish, Arabic.
pub fn tr(texts: [&'static str; 7]) -> &'static str {
    let [en, fr, de, es, it, tr, ar] = texts;
    match lang() {
        Lang::En => en,
        Lang::Fr => fr,
        Lang::De => de,
        Lang::Es => es,
        Lang::It => it,
        Lang::Tr => tr,
        Lang::Ar => ar,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_language_from_a_locale() {
        assert!(from_locale("fr-FR") == Lang::Fr);
        assert!(from_locale("de_AT") == Lang::De);
        assert!(from_locale("es") == Lang::Es);
        assert!(from_locale("it-CH") == Lang::It);
        assert!(from_locale("tr-TR") == Lang::Tr);
        assert!(from_locale("ar-SY") == Lang::Ar);
        assert!(from_locale("pt-BR") == Lang::En);
        assert!(from_locale("") == Lang::En);
    }
}
