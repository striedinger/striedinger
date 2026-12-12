use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Prng {
    state: u64,
}

impl Prng {
    const MULTIPLIER: u64 = 0x5D58_8B65_6C07_8965;
    const INCREMENT: u64 = 0x0026_9EC3;

    #[must_use]
    pub fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    fn next_u32(&mut self) -> u32 {
        self.state = self
            .state
            .wrapping_mul(Self::MULTIPLIER)
            .wrapping_add(Self::INCREMENT);
        let [high @ .., _, _, _, _] = self.state.to_be_bytes();
        u32::from_be_bytes(high)
    }

    #[doc = "# Panics\nPanics if the bound is zero."]
    pub fn below(&mut self, bound: u32) -> u32 {
        assert!(bound > 0, "the bound of a random roll must be positive");
        let scaled = u64::from(self.next_u32()) * u64::from(bound);
        let [high @ .., _, _, _, _] = scaled.to_be_bytes();
        u32::from_be_bytes(high)
    }

    #[doc = "# Panics\nPanics if the exclusive upper bound is less than or equal to the lower bound."]
    pub fn range(&mut self, min: u32, max_exclusive: u32) -> u32 {
        assert!(min < max_exclusive, "a random range must not be empty");
        min + self.below(max_exclusive - min)
    }

    pub fn chance(&mut self, numerator: u32, denominator: u32) -> bool {
        self.below(denominator) < numerator
    }
}
