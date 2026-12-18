use oxc_regular_expression::ast::{
    CharacterClassContents, CharacterClassEscapeKind, Disjunction, Pattern, Term,
};
use std::collections::BTreeSet;

#[derive(Default)]
pub(in crate::frontend) struct Samples(BTreeSet<String>);

impl Samples {
    pub(in crate::frontend) fn example(pattern: &Pattern<'_>) -> Option<String> {
        let mut sample = Sample {
            text: String::new(),
            variant: 0,
            remaining: 128,
        };
        sample.sequence(&pattern.body, 0)?;
        (sample.text.len() <= 64).then_some(sample.text)
    }
    pub(super) fn literal(&mut self, text: &str) {
        self.insert(text, false);
    }

    pub(in crate::frontend) fn add(
        &mut self,
        text: &str,
        insensitive: bool,
        pattern: &Pattern<'_>,
    ) {
        for word in text
            .split(|c: char| !c.is_ascii_alphanumeric())
            .filter(|w| !w.is_empty() && w.len() <= 24)
        {
            self.insert(word, insensitive);
        }
        for variant in 0..16 {
            let mut sample = Sample {
                text: String::new(),
                variant,
                remaining: 128,
            };
            if sample.sequence(&pattern.body, 0).is_some() {
                self.insert(&sample.text, insensitive);
            }
        }
    }

    fn insert(&mut self, word: &str, insensitive: bool) {
        self.0.insert(word.to_owned());
        if !insensitive {
            return;
        }
        for (i, c) in word.bytes().enumerate() {
            let replacement = match c.to_ascii_lowercase() {
                b's' => "\u{017f}",
                b'k' => "\u{212a}",
                _ => continue,
            };
            let mut variant = word.to_owned();
            variant.replace_range(i..=i, replacement);
            self.0.insert(variant);
        }
    }

    pub(in crate::frontend) fn finish(mut self, other: Self) -> Vec<String> {
        self.0.extend(other.0);
        let seeds = [
            "", "a", "A", "\u{017f}", "\u{212a}", "😀", "a😀", "0", "1", " ", "\n",
        ];
        for seed in seeds {
            self.0.remove(seed);
        }
        let mut inputs: Vec<_> = self.0.into_iter().take(256 - seeds.len()).collect();
        inputs.extend(seeds.map(str::to_owned));
        inputs.sort_unstable_by(|a, b| a.len().cmp(&b.len()).then_with(|| a.cmp(b)));
        inputs
    }
}

struct Sample {
    text: String,
    variant: usize,
    remaining: usize,
}

impl Sample {
    fn sequence(&mut self, group: &Disjunction<'_>, depth: u8) -> Option<()> {
        let branch = group.body.get(self.variant % group.body.len().max(1))?;
        for term in &branch.body {
            self.term(term, depth)?;
        }
        Some(())
    }

    fn class(&self, kind: CharacterClassEscapeKind) -> char {
        match kind {
            CharacterClassEscapeKind::D => '0',
            CharacterClassEscapeKind::S => ' ',
            CharacterClassEscapeKind::NegativeW => '-',
            _ => ['s', 'k', 'a', 'z'][self.variant % 4],
        }
    }

    fn term(&mut self, term: &Term<'_>, depth: u8) -> Option<()> {
        if depth >= 12 || self.remaining == 0 {
            return None;
        }
        self.remaining -= 1;
        let character = match term {
            Term::BoundaryAssertion(_) => return Some(()),
            Term::CapturingGroup(g) => return self.sequence(&g.body, depth + 1),
            Term::IgnoreGroup(g) => return self.sequence(&g.body, depth + 1),
            Term::Quantifier(q) => {
                let n = if q.min == 0 && self.variant >= 2 && q.max != Some(0) {
                    1
                } else {
                    q.min
                };
                if n > 32 {
                    return None;
                }
                for _ in 0..n {
                    self.term(&q.body, depth + 1)?;
                }
                return Some(());
            }
            Term::Character(c) => char::from_u32(c.value)?,
            Term::Dot(_) => ['a', '😀', 'k', 's'][self.variant % 4],
            Term::CharacterClassEscape(e) => self.class(e.kind),
            Term::CharacterClass(group) if !group.negative => {
                let member = group.body.get(self.variant % group.body.len().max(1))?;
                match member {
                    CharacterClassContents::Character(c) => char::from_u32(c.value)?,
                    CharacterClassContents::CharacterClassEscape(e) => self.class(e.kind),
                    CharacterClassContents::CharacterClassRange(r) => {
                        let range = r.min.value..=r.max.value;
                        let target = ['s', 'k', 'S', 'K'][self.variant % 4];
                        if range.contains(&u32::from(target)) {
                            target
                        } else {
                            char::from_u32(r.min.value)?
                        }
                    }
                    _ => return None,
                }
            }
            _ => return None,
        };
        self.text.push(character);
        (self.text.len() <= 32).then_some(())
    }
}
