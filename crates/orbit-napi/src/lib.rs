use napi_derive::napi;
use orbit_core::{build_suggestions, fold_text, fuzzy_score, normalize_input, Suggestion, SuggestionSource};

#[napi(object)]
pub struct JsParsedInput {
    pub kind: String,
    pub url: String,
    pub query: Option<String>,
}

#[napi(object)]
pub struct JsSuggestionSource {
    pub kind: String,
    pub title: String,
    pub url: String,
    pub visited_at: Option<i64>,
    pub visit_count: Option<i64>,
    pub favicon_url: Option<String>,
    pub id: Option<String>,
}

#[napi(object)]
pub struct JsSuggestion {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub url: String,
    pub subtitle: Option<String>,
    pub favicon_url: Option<String>,
    pub score: f64,
}

fn parse_kind(kind: &str) -> orbit_core::SuggestionKind {
    match kind {
        "bookmark" => orbit_core::SuggestionKind::Bookmark,
        "tab" => orbit_core::SuggestionKind::Tab,
        "search" => orbit_core::SuggestionKind::Search,
        _ => orbit_core::SuggestionKind::History,
    }
}

fn kind_to_string(kind: orbit_core::SuggestionKind) -> String {
    match kind {
        orbit_core::SuggestionKind::History => "history".to_string(),
        orbit_core::SuggestionKind::Bookmark => "bookmark".to_string(),
        orbit_core::SuggestionKind::Tab => "tab".to_string(),
        orbit_core::SuggestionKind::Search => "search".to_string(),
    }
}

#[napi]
pub fn normalize_input_js(input: String, search_template: String, allow_file: Option<bool>) -> JsParsedInput {
    let parsed = normalize_input(&input, &search_template, allow_file.unwrap_or(false));
    JsParsedInput {
        kind: match parsed.kind {
            orbit_core::ParsedInputKind::Url => "url".to_string(),
            orbit_core::ParsedInputKind::Search => "search".to_string(),
            orbit_core::ParsedInputKind::Internal => "internal".to_string(),
        },
        url: parsed.url,
        query: parsed.query,
    }
}

#[napi]
pub fn fold_text_js(value: String) -> String {
    fold_text(&value)
}

#[napi]
pub fn fuzzy_score_js(query: String, text: String) -> f64 {
    fuzzy_score(&query, &text)
}

#[napi]
pub fn build_suggestions_js(
    query: String,
    sources: Vec<JsSuggestionSource>,
    search_url_template: String,
    limit: u32,
    now_ms: i64,
) -> Vec<JsSuggestion> {
    let mapped: Vec<SuggestionSource> = sources
        .into_iter()
        .map(|s| SuggestionSource {
            kind: parse_kind(&s.kind),
            title: s.title,
            url: s.url,
            visited_at: s.visited_at,
            visit_count: s.visit_count,
            favicon_url: s.favicon_url,
            id: s.id,
        })
        .collect();

    let out: Vec<Suggestion> = build_suggestions(
        &query,
        &mapped,
        &search_url_template,
        limit as usize,
        now_ms,
    );

    out.into_iter()
        .map(|s| JsSuggestion {
            id: s.id,
            kind: kind_to_string(s.kind),
            title: s.title,
            url: s.url,
            subtitle: s.subtitle,
            favicon_url: s.favicon_url,
            score: s.score,
        })
        .collect()
}
