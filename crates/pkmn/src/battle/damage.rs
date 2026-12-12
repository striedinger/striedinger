use crate::stats::{MODIFIER_SCALE, apply_modifier, saturate_u32};

pub const DAMAGE_ROLLS: u32 = 16;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DamageInput {
    pub level: u8,
    pub power: u16,
    pub attack: u32,
    pub defense: u32,
    pub spread: Option<u32>,
    pub weather_modifier: Option<u32>,
    pub critical: bool,
    pub roll: u32,
    pub stab_modifier: u32,
    pub type_modifier: i8,
    pub burned: bool,
    pub final_modifier: u32,
}

impl DamageInput {
    #[must_use]
    pub fn neutral(level: u8, power: u16, attack: u32, defense: u32) -> Self {
        Self {
            level,
            power,
            attack,
            defense,
            spread: None,
            weather_modifier: None,
            critical: false,
            roll: 0,
            stab_modifier: MODIFIER_SCALE,
            type_modifier: 0,
            burned: false,
            final_modifier: MODIFIER_SCALE,
        }
    }
}

pub const STAB_MODIFIER: u32 = MODIFIER_SCALE * 3 / 2;
const BURN_MODIFIER: u32 = MODIFIER_SCALE / 2;

pub const SPREAD_MODIFIER: u32 = MODIFIER_SCALE * 3 / 4;
pub const FREE_FOR_ALL_SPREAD_MODIFIER: u32 = MODIFIER_SCALE / 2;

#[must_use]
pub fn calculate_damage(input: &DamageInput) -> u32 {
    let level_factor = u64::from(input.level) * 2 / 5 + 2;
    let defense = u64::from(input.defense.max(1));
    let base = level_factor * u64::from(input.power) * u64::from(input.attack) / defense / 50 + 2;
    let mut damage = saturate_u32(base);
    if let Some(modifier) = input.spread {
        damage = apply_modifier(damage, modifier);
    }
    if let Some(modifier) = input.weather_modifier {
        damage = apply_modifier(damage, modifier);
    }
    if input.critical {
        damage = damage * 3 / 2;
    }
    damage = damage * (100 - input.roll.min(DAMAGE_ROLLS - 1)) / 100;
    damage = apply_modifier(damage, input.stab_modifier);
    let magnitude = u32::from(input.type_modifier.unsigned_abs());
    damage = if input.type_modifier >= 0 {
        damage.checked_shl(magnitude).unwrap_or(u32::MAX)
    } else {
        damage.checked_shr(magnitude).unwrap_or(0)
    };
    if input.burned {
        damage = apply_modifier(damage, BURN_MODIFIER);
    }
    apply_modifier(damage, input.final_modifier).max(1)
}
