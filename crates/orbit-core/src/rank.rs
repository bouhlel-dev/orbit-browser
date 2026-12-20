use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SuggestionKind {
    History,
    Bookmark,
    Tab,
    Search,
}

impl SuggestionKind {
    fn rank(self) -> i32 {
        match self {
            Self::Tab => 3,
            Self::Bookmark => 2,
            Self::History => 1,
            Self::Search => 0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionSource {
    pub kind: SuggestionKind,
    pub title: String,
    pub url: String,
    #[serde(default)]
    pub visited_at: Option<i64>,
    #[serde(default)]
    pub visit_count: Option<i64>,
    #[serde(default)]
    pub favicon_url: Option<String>,
    #[serde(default)]
    pub id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub id: String,
    pub kind: SuggestionKind,
    pub title: String,
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub favicon_url: Option<String>,
    pub score: f64,
}

const DAY_MS: i64 = 86_400_000;

pub fn fold_text(value: &str) -> String {
    // NFD-ish accent stripping for common Latin chars + lowercase.
    // This is a pragmatic Rust mirror of the JS NFD + combining-mark removal.
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        for d in decompose_latin(c) {
            if !is_combining_mark(d) {
                for lc in d.to_lowercase() {
                    out.push(lc);
                }
            }
        }
    }
    out.trim().to_string()
}

fn is_combining_mark(c: char) -> bool {
    // Basic combining diacriticals range used by NFD for Latin.
    ('\u{0300}'..='\u{036F}').contains(&c)
}

fn decompose_latin(c: char) -> Vec<char> {
    // Minimal decomposition for common accented chars. This covers the cases
    // we care about (cafǸ, etc.) without pulling a heavy unicode crate.
    match c {
        'À' => vec!['A', '\u{0300}'],
        'Á' => vec!['A', '\u{0301}'],
        'Â' => vec!['A', '\u{0302}'],
        'Ã' => vec!['A', '\u{0303}'],
        'Ä' => vec!['A', '\u{0308}'],
        'Å' => vec!['A', '\u{030A}'],
        'à' => vec!['a', '\u{0300}'],
        'á' => vec!['a', '\u{0301}'],
        'â' => vec!['a', '\u{0302}'],
        'ã' => vec!['a', '\u{0303}'],
        'ä' => vec!['a', '\u{0308}'],
        'å' => vec!['a', '\u{030A}'],
        'Ç' => vec!['C', '\u{0327}'],
        'ç' => vec!['c', '\u{0327}'],
        'È' => vec!['E', '\u{0300}'],
        'É' => vec!['E', '\u{0301}'],
        'Ê' => vec!['E', '\u{0302}'],
        'Ë' => vec!['E', '\u{0308}'],
        'è' => vec!['e', '\u{0300}'],
        'é' => vec!['e', '\u{0301}'],
        'ê' => vec!['e', '\u{0302}'],
        'ë' => vec!['e', '\u{0308}'],
        'Ì' => vec!['I', '\u{0300}'],
        'Í' => vec!['I', '\u{0301}'],
        'Î' => vec!['I', '\u{0302}'],
        'Ï' => vec!['I', '\u{0308}'],
        'ì' => vec!['i', '\u{0300}'],
        'í' => vec!['i', '\u{0301}'],
        'î' => vec!['i', '\u{0302}'],
        'ï' => vec!['i', '\u{0308}'],
        'Ñ' => vec!['N', '\u{0303}'],
        'ñ' => vec!['n', '\u{0303}'],
        'Ò' => vec!['O', '\u{0300}'],
        'Ó' => vec!['O', '\u{0301}'],
        'Ô' => vec!['O', '\u{0302}'],
        'Õ' => vec!['O', '\u{0303}'],
        'Ö' => vec!['O', '\u{0308}'],
        'ò' => vec!['o', '\u{0300}'],
        'ó' => vec!['o', '\u{0301}'],
        'ô' => vec!['o', '\u{0302}'],
        'õ' => vec!['o', '\u{0303}'],
        'ö' => vec!['o', '\u{0308}'],
        'Ù' => vec!['U', '\u{0300}'],
        'Ú' => vec!['U', '\u{0301}'],
        'Û' => vec!['U', '\u{0302}'],
        'Ü' => vec!['U', '\u{0308}'],
        'ù' => vec!['u', '\u{0300}'],
        'ú' => vec!['u', '\u{0301}'],
        'û' => vec!['u', '\u{0302}'],
        'ü' => vec!['u', '\u{0308}'],
        'Ý' => vec!['Y', '\u{0301}'],
        'ý' => vec!['y', '\u{0301}'],
        'ÿ' => vec!['y', '\u{0308}'],
        'Æ' => vec!['A', 'E'],
        'æ' => vec!['a', 'e'],
        'Œ' => vec!['O', 'E'],
        'œ' => vec!['o', 'e'],
        _ => vec![c],
    }
}

fn subsequence_score(needle: &str, haystack: &str) -> f64 {
    if needle.is_empty() {
        return 0.0;
    }
    let needle: Vec<char> = needle.chars().collect();
    let hay: Vec<char> = haystack.chars().collect();
    let mut index = 0usize;
    let mut gaps: i32 = 0;
    let mut last_match: Option<usize> = None;
    for (i, ch) in hay.iter().enumerate() {
        if index < needle.len() && *ch == needle[index] {
            if let Some(last) = last_match {
                gaps += (i as i32 - last as i32 - 1).max(0);
            }
            last_match = Some(i);
            index += 1;
            if index == needle.len() {
                break;
            }
        }
    }
    if index < needle.len() {
        return 0.0;
    }
    let density = needle.len() as f64 / (needle.len() as f64 + gaps as f64);
    0.42 + 0.22 * density
}

pub fn fuzzy_score(query: &str, text: &str) -> f64 {
    score_folded(&fold_text(query), text)
}

fn score_folded(q: &str, text: &str) -> f64 {
    let t = fold_text(text);
    if q.is_empty() || t.is_empty() {
        return 0.0;
    }
    if t == q {
        return 1.0;
    }
    if t.starts_with(q) {
        return 0.9 + 0.1 * (q.chars().count() as f64 / t.chars().count() as f64);
    }
    let token_start = t
        .split(|c: char| c.is_whitespace() || "-_/.:".contains(c))
        .any(|token| token.starts_with(q));
    if token_start {
        return 0.84;
    }
    if let Some(index) = t.find(q) {
        let _ = index;
        return 0.62 + 0.18 * (q.chars().count() as f64 / t.chars().count() as f64);
    }
    subsequence_score(q, &t)
}

fn cheap_host(url: &str) -> String {
    let rest = url.split_once("://").map(|x| x.1).unwrap_or(url);
    let authority = rest.split(&['/', '?', '#'][..]).next().unwrap_or(rest);
    let host = authority.rsplit_once('@').map(|x| x.1).unwrap_or(authority);
    host.to_string()
}

fn dedupe_key(url: &str) -> String {
    let without_hash = url.split('#').next().unwrap_or(url);
    let rest = without_hash
        .split_once("://")
        .map(|x| x.1)
        .unwrap_or(without_hash);
    let (authority, path) = match rest.find('/') {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, ""),
    };
    let trimmed = path.trim_end_matches('/');
    format!("{}{}", authority.to_ascii_lowercase(), trimmed.to_ascii_lowercase())
}

fn source_score(folded_query: &str, source: &SuggestionSource, now: i64) -> f64 {
    if folded_query.is_empty() {
        return 0.0;
    }
    let host = cheap_host(&source.url);
    let title = score_folded(folded_query, &source.title);
    let host_score = score_folded(folded_query, &host);
    let url_score = score_folded(folded_query, &source.url) * 0.72;
    let mut score = title.max(host_score * 0.94).max(url_score);

    match source.kind {
        SuggestionKind::History => {
            let age = source
                .visited_at
                .map(|v| (now - v).max(0) as f64)
                .unwrap_or(i64::MAX as f64);
            let recency = (-age / (3.0 * DAY_MS as f64)).exp();
            let freq = ((source.visit_count.unwrap_or(1).max(1) as f64).ln_1p() / 4.0).min(1.0);
            score += 0.1 * recency + 0.05 * freq;
        }
        SuggestionKind::Tab => score += 0.06,
        SuggestionKind::Bookmark => score += 0.02,
        SuggestionKind::Search => {}
    }
    if score > 0.15 {
        score += 0.04;
    }
    score
}

pub fn build_suggestions(
    query: &str,
    sources: &[SuggestionSource],
    search_url_template: &str,
    limit: usize,
    now_ms: i64,
) -> Vec<Suggestion> {
    let trimmed = query.trim();
    let folded_query = if trimmed.is_empty() {
        String::new()
    } else {
        fold_text(trimmed)
    };

    let mut best: HashMap<String, Suggestion> = HashMap::new();

    for source in sources {
        let score = if !trimmed.is_empty() {
            let s = source_score(&folded_query, source, now_ms);
            if s <= 0.15 {
                continue;
            }
            s
        } else {
            if source.kind != SuggestionKind::History {
                continue;
            }
            let age = source
                .visited_at
                .map(|v| (now_ms - v).max(0))
                .unwrap_or(i64::MAX);
            let age_f = age as f64;
            let mut s = (-age_f / (7.0 * DAY_MS as f64)).exp()
                + ((source.visit_count.unwrap_or(1).max(1) as f64) / 40.0).min(0.3);
            if age > 30 * DAY_MS {
                continue;
            }
            // keep s
            let _ = &mut s;
            s
        };

        let key = dedupe_key(&source.url);
        let candidate = Suggestion {
            id: source.id.clone().unwrap_or_else(|| source.url.clone()),
            kind: source.kind,
            title: if source.title.is_empty() {
                source.url.clone()
            } else {
                source.title.clone()
            },
            url: source.url.clone(),
            subtitle: Some(cheap_host(&source.url)),
            favicon_url: source.favicon_url.clone(),
            score,
        };

        match best.get(&key) {
            Some(existing) if existing.score >= score => {}
            _ => {
                best.insert(key, candidate);
            }
        }
    }

    let mut ranked: Vec<Suggestion> = best.into_values().collect();
    ranked.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.kind.rank().cmp(&a.kind.rank()))
    });

    if trimmed.is_empty() {
        ranked.truncate(limit.min(6));
        return ranked;
    }

    let mut results: Vec<Suggestion> = ranked.into_iter().take(limit.saturating_sub(1)).collect();
    let search_url = if search_url_template.contains("%s") {
        let mut enc = String::new();
        for b in trimmed.bytes() {
            match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => enc.push(b as char),
                b' ' => enc.push_str("%20"),
                _ => {
                    enc.push('%');
                    enc.push(char::from(if (b >> 4) < 10 { b'0' + (b >> 4) } else { b'A' + (b >> 4) - 10 }));
                    enc.push(char::from(if (b & 0x0F) < 10 { b'0' + (b & 0x0F) } else { b'A' + (b & 0x0F) - 10 }));
                }
            }
        }
        search_url_template.replacen("%s", &enc, 1)
    } else {
        crate::url::internal_url("search", Some(&[("q", trimmed)]))
    };

    let search = Suggestion {
        id: "orbit-search".to_string(),
        kind: SuggestionKind::Search,
        title: trimmed.to_string(),
        url: search_url,
        subtitle: None,
        favicon_url: None,
        score: 0.0,
    };
    let mut out = Vec::with_capacity(results.len() + 1);
    out.push(search);
    out.append(&mut results);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fold_strips_accents() {
        assert_eq!(fold_text("Caf\u{00E9}"), "cafe");
    }

    #[test]
    fn fuzzy_prefix_scores_high() {
        assert!(fuzzy_score("git", "GitHub") > 0.8);
        assert!(fuzzy_score("xyz", "GitHub") == 0.0);
    }

    #[test]
    fn builds_search_first() {
        let out = build_suggestions(
            "git",
            &[SuggestionSource {
                kind: SuggestionKind::History,
                title: "GitHub".into(),
                url: "https://github.com".into(),
                visited_at: Some(1_700_000_000_000),
                visit_count: Some(5),
                favicon_url: None,
                id: None,
            }],
            "orbit://search?q=%s",
            8,
            1_700_000_100_000,
        );
        assert_eq!(out[0].kind, SuggestionKind::Search);
        assert!(out.iter().any(|s| s.url == "https://github.com"));
    }
}
