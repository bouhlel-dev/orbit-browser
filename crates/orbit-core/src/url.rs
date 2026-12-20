use serde::{Deserialize, Serialize};

pub const INTERNAL_PAGES: &[&str] = &["home", "history", "bookmarks", "settings", "search"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InternalPage {
    Home,
    History,
    Bookmarks,
    Settings,
    Search,
}

impl InternalPage {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Home => "home",
            Self::History => "history",
            Self::Bookmarks => "bookmarks",
            Self::Settings => "settings",
            Self::Search => "search",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "home" => Some(Self::Home),
            "history" => Some(Self::History),
            "bookmarks" => Some(Self::Bookmarks),
            "settings" => Some(Self::Settings),
            "search" => Some(Self::Search),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedInternalUrl {
    pub page: String,
    pub query: String,
    pub raw: String,
}

const INTERNAL_SCHEME: &str = "orbit:";

pub fn is_internal_url(url: &str) -> bool {
    url.starts_with(INTERNAL_SCHEME)
}

pub fn parse_internal_url(url: &str) -> Option<ParsedInternalUrl> {
    if !is_internal_url(url) {
        return None;
    }
    let stripped = url[INTERNAL_SCHEME.len()..].trim_start_matches('/');
    let (page_raw, query_raw) = stripped.split_once('?').unwrap_or((stripped, ""));
    let page = page_raw.trim_end_matches('/');
    InternalPage::parse(page)?;
    Some(ParsedInternalUrl {
        page: page.to_string(),
        query: query_raw.to_string(),
        raw: url.to_string(),
    })
}

pub fn internal_url(page: &str, params: Option<&[(&str, &str)]>) -> String {
    let mut out = format!("{INTERNAL_SCHEME}//{page}");
    if let Some(params) = params {
        if !params.is_empty() {
            out.push('?');
            for (i, (k, v)) in params.iter().enumerate() {
                if i > 0 {
                    out.push('&');
                }
                out.push_str(&encode_component(k));
                out.push('=');
                out.push_str(&encode_component(v));
            }
        }
    }
    out
}

fn encode_component(value: &str) -> String {
    // Minimal percent-encoding for query values (UTF-8 bytes).
    let mut out = String::with_capacity(value.len());
    for b in value.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            b' ' => out.push_str("%20"),
            _ => {
                out.push('%');
                out.push(hex_upper(b >> 4));
                out.push(hex_upper(b & 0x0F));
            }
        }
    }
    out
}

fn hex_upper(n: u8) -> char {
    match n {
        0..=9 => (b'0' + n) as char,
        10..=15 => (b'A' + (n - 10)) as char,
        _ => '0',
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ParsedInputKind {
    Url,
    Search,
    Internal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedInput {
    pub kind: ParsedInputKind,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub query: Option<String>,
}

fn has_scheme(input: &str) -> bool {
    let mut chars = input.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    if !first.is_ascii_alphabetic() {
        return false;
    }
    let mut saw_colon = false;
    for c in chars {
        if c == ':' {
            saw_colon = true;
            break;
        }
        if !(c.is_ascii_alphanumeric() || c == '+' || c == '.' || c == '-') {
            return false;
        }
    }
    saw_colon
}

fn is_localhost(input: &str) -> bool {
    let lower = input.to_ascii_lowercase();
    if lower == "localhost" {
        return true;
    }
    if let Some(rest) = lower.strip_prefix("localhost:") {
        let port = rest.split('/').next().unwrap_or("");
        return !port.is_empty() && port.chars().all(|c| c.is_ascii_digit());
    }
    if let Some(rest) = lower.strip_prefix("localhost/") {
        let _ = rest;
        return true;
    }
    false
}

fn is_ipv4_like(input: &str) -> bool {
    // Accepts basic IPv4 with optional :port/path, mirrors JS intent.
    let host_port = input.split('/').next().unwrap_or(input);
    let (host, port) = host_port.split_once(':').unwrap_or((host_port, ""));
    if !port.is_empty() && !port.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    let parts: Vec<&str> = host.split('.').collect();
    if parts.len() != 4 {
        return false;
    }
    parts.iter().all(|p| {
        if p.is_empty() || !p.chars().all(|c| c.is_ascii_digit()) {
            return false;
        }
        match p.parse::<u16>() {
            Ok(n) => n <= 255,
            Err(_) => false,
        }
    })
}

fn looks_like_domain(input: &str) -> bool {
    if input.chars().any(|c| c.is_whitespace() || c == '/' || c == '?' || c == '#') {
        // still may be a domain with path; check the host portion
    }
    let host = input.split(&['/', '?', '#'][..]).next().unwrap_or(input);
    if host.is_empty() || host.starts_with('.') || host.ends_with('.') {
        return false;
    }
    let Some(dot) = host.rfind('.') else {
        return false;
    };
    if dot == 0 || dot + 1 >= host.len() {
        return false;
    }
    // TLD part should have at least 2 chars and be letters/digits/hyphen reasonable
    let tld = &host[dot + 1..];
    if tld.len() < 2 {
        return false;
    }
    host.chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == ':')
        && !host.contains(' ')
}

fn search_for(query: &str, template: &str) -> ParsedInput {
    let encoded = encode_component(query);
    let url = if template.contains("%s") {
        template.replacen("%s", &encoded, 1)
    } else {
        format!("{template}{encoded}")
    };
    ParsedInput {
        kind: ParsedInputKind::Search,
        url,
        query: Some(query.to_string()),
    }
}

pub fn normalize_input(raw_input: &str, search_template: &str, allow_file: bool) -> ParsedInput {
    let input = raw_input.trim();
    if input.is_empty() {
        return ParsedInput {
            kind: ParsedInputKind::Search,
            url: search_template.replace("%s", ""),
            query: Some(String::new()),
        };
    }

    if is_internal_url(input) {
        return ParsedInput {
            kind: ParsedInputKind::Internal,
            url: input.to_string(),
            query: None,
        };
    }

    if is_localhost(input) || is_ipv4_like(input) {
        return ParsedInput {
            kind: ParsedInputKind::Url,
            url: format!("http://{input}"),
            query: None,
        };
    }

    if has_scheme(input) {
        let scheme = input.split(':').next().unwrap_or("").to_ascii_lowercase();
        let allowed = scheme == "http" || scheme == "https" || (allow_file && scheme == "file");
        if allowed {
            return ParsedInput {
                kind: ParsedInputKind::Url,
                url: input.to_string(),
                query: None,
            };
        }
        return search_for(input, search_template);
    }

    if input.chars().any(|c| c.is_whitespace()) {
        return search_for(input, search_template);
    }

    if looks_like_domain(input) {
        return ParsedInput {
            kind: ParsedInputKind::Url,
            url: format!("https://{input}"),
            query: None,
        };
    }

    search_for(input, search_template)
}

pub fn host_of(url: &str) -> String {
    // Lightweight host extraction without full URL parser dependency.
    if let Some(rest) = url.split_once("://").map(|x| x.1) {
        let authority = rest.split(&['/', '?', '#'][..]).next().unwrap_or(rest);
        let host = authority.rsplit_once('@').map(|x| x.1).unwrap_or(authority);
        // strip port
        if host.starts_with('[') {
            // IPv6 literal
            return host
                .split(']')
                .next()
                .unwrap_or(host)
                .trim_start_matches('[')
                .to_string();
        }
        return host.split(':').next().unwrap_or(host).to_string();
    }
    String::new()
}

pub struct HostOf;

pub fn pretty_url(url: &str) -> String {
    if is_internal_url(url) {
        if let Some(parsed) = parse_internal_url(url) {
            return format!("orbit://{}", parsed.page);
        }
        return url.to_string();
    }
    if let Some(rest) = url.split_once("://").map(|x| x.1) {
        let (authority, tail) = match rest.find(&['/', '?', '#'][..]) {
            Some(i) => (&rest[..i], &rest[i..]),
            None => (rest, ""),
        };
        if tail == "/" {
            return authority.to_string();
        }
        return format!("{authority}{tail}");
    }
    url.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn internal_url_round_trip() {
        let url = internal_url("search", Some(&[("q", "hello world")]));
        assert_eq!(url, "orbit://search?q=hello%20world");
        let parsed = parse_internal_url(&url).unwrap();
        assert_eq!(parsed.page, "search");
        assert_eq!(parsed.query, "q=hello%20world");
    }

    #[test]
    fn normalize_domain() {
        let p = normalize_input("example.com", "orbit://search?q=%s", false);
        assert_eq!(p.kind, ParsedInputKind::Url);
        assert_eq!(p.url, "https://example.com");
    }

    #[test]
    fn normalize_query() {
        let p = normalize_input("cats and dogs", "orbit://search?q=%s", false);
        assert_eq!(p.kind, ParsedInputKind::Search);
        assert_eq!(p.url, "orbit://search?q=cats%20and%20dogs");
        assert_eq!(p.query.as_deref(), Some("cats and dogs"));
    }

    #[test]
    fn normalize_localhost() {
        let p = normalize_input("localhost:3000/docs", "orbit://search?q=%s", false);
        assert_eq!(p.kind, ParsedInputKind::Url);
        assert_eq!(p.url, "http://localhost:3000/docs");
    }

    #[test]
    fn rejects_javascript_scheme_as_search() {
        let p = normalize_input("javascript:alert(1)", "orbit://search?q=%s", false);
        assert_eq!(p.kind, ParsedInputKind::Search);
    }

    #[test]
    fn host_extraction() {
        assert_eq!(host_of("https://www.example.com/path"), "www.example.com");
        assert_eq!(host_of("orbit://home"), "home");
    }
}
