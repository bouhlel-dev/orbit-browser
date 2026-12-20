use criterion::{black_box, criterion_group, criterion_main, Criterion};
use orbit_core::{build_suggestions, SuggestionKind, SuggestionSource};

fn make_sources(n: usize) -> Vec<SuggestionSource> {
    (0..n)
        .map(|i| SuggestionSource {
            kind: if i % 3 == 0 {
                SuggestionKind::Bookmark
            } else {
                SuggestionKind::History
            },
            title: format!("Example site {i}"),
            url: format!("https://example{i}.com/path/{i}"),
            visited_at: Some(1_700_000_000_000i64 - (i as i64) * 1000),
            visit_count: Some((i % 20) as i64 + 1),
            favicon_url: None,
            id: Some(format!("id-{i}")),
        })
        .collect()
}

fn bench_build_suggestions(c: &mut Criterion) {
    let sources = make_sources(5000);
    c.bench_function("build_suggestions_5k", |b| {
        b.iter(|| {
            build_suggestions(
                black_box("exam"),
                black_box(&sources),
                "orbit://search?q=%s",
                8,
                1_700_000_100_000,
            )
        })
    });
}

criterion_group!(benches, bench_build_suggestions);
criterion_main!(benches);
