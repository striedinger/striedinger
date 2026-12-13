use super::{Bytes, Link};
use num_traits::ToPrimitive;

#[derive(Clone, Copy)]
pub(super) enum Value {
    Num(f64),
    Bool(bool),
    BarRef,
    CanvasRef,
    Bar,
    Parent,
    Canvas,
    Style,
    Context,
    Computed,
    Color,
    Stream,
    Audio,
    Source,
    Analyser,
    Buffer,
    Entries,
    Window,
    Math,
    Callback,
    ContextName,
    Attribute,
    Decimal(u16),
    Transform,
    Void,
}

impl Value {
    pub(super) fn number(self) -> Option<f64> {
        if let Self::Num(n) = self {
            Some(n)
        } else {
            None
        }
    }

    pub(super) fn truthy(self) -> bool {
        match self {
            Self::Num(n) => n != 0.,
            Self::Bool(b) => b,
            Self::Void => false,
            _ => true,
        }
    }

    pub(super) fn finite(n: f64) -> Option<Self> {
        n.is_finite().then_some(Self::Num(n))
    }
}

fn integer(n: f64) -> Option<u16> {
    (n.fract() == 0.).then(|| n.to_u16()).flatten()
}

#[derive(Default)]
pub(super) struct Device {
    pub(super) pending: Option<Bytes>,
    pub(super) write: Option<u16>,
    pub(super) sample: u8,
    pub(super) buffer: Option<u16>,
    pub(super) filled: bool,
    requests: u8,
    audio: bool,
    source: bool,
    analyser: bool,
    connected: bool,
    size: Option<u16>,
    width: Option<u16>,
    height: Option<u16>,
}

impl Device {
    pub(super) fn get(&self, receiver: Value, key: &str) -> Option<Value> {
        use Value::{
            Analyser, Bar, BarRef, Buffer, Canvas, CanvasRef, Color, Computed, Num, Parent, Style,
            Window,
        };
        Some(match (receiver, key) {
            (BarRef, "current") => Bar,
            (CanvasRef, "current") => Canvas,
            (Bar, "parentElement") => Parent,
            (Bar, "style") => Style,
            (Canvas, "clientWidth" | "clientHeight") => Num(0.),
            (Canvas, "width") => Num(f64::from(self.width.unwrap_or(300))),
            (Canvas, "height") => Num(f64::from(self.height.unwrap_or(150))),
            (Window, "devicePixelRatio") => Num(1.),
            (Computed, "color") => Color,
            (Analyser, "fftSize") => Num(f64::from(self.size?)),
            (Buffer, "length") => Num(f64::from(self.buffer?)),
            _ => return None,
        })
    }

    pub(super) fn set(&mut self, receiver: Value, key: &str, value: Value) -> Option<()> {
        use Value::{Analyser, Canvas, Color, Context, Num, Style, Transform};
        match (receiver, key, value) {
            (Analyser, "fftSize", Num(n)) if self.buffer.is_none() => {
                let size = integer(n)?;
                if !(32..=2048).contains(&size) || !size.is_power_of_two() {
                    return None;
                }
                self.size = Some(size);
            }
            (Canvas, "width", Num(n)) => self.width = Some(integer(n)?),
            (Canvas, "height", Num(n)) => self.height = Some(integer(n)?),
            (Context, "strokeStyle", Color)
            | (Context, "lineWidth", Num(_))
            | (Style, "transform", Transform) => (),
            _ => return None,
        }
        Some(())
    }

    pub(super) fn construct(&mut self, name: &str, args: &[Value]) -> Option<Value> {
        match (name, args) {
            ("AudioContext", []) if !self.audio => {
                self.audio = true;
                Some(Value::Audio)
            }
            ("Float32Array", [Value::Num(n)])
                if self.buffer.is_none() && integer(*n)? == self.size? =>
            {
                self.buffer = self.size;
                Some(Value::Buffer)
            }
            _ => None,
        }
    }

    pub(super) fn global(&mut self, name: &str, args: &[Value], span: Bytes) -> Option<Value> {
        match (name, args) {
            ("String", [Value::Num(n)]) => Some(Value::Decimal(integer(*n)?)),
            ("requestAnimationFrame", [Value::Callback]) if self.pending.is_none() => {
                self.pending = Some(span);
                self.requests = self.requests.checked_add(1)?;
                Some(Value::Num(f64::from(self.requests)))
            }
            ("getComputedStyle", [Value::Canvas]) => Some(Value::Computed),
            _ => None,
        }
    }

    pub(super) fn method(
        &mut self,
        receiver: Value,
        name: &str,
        args: &[Value],
        span: Bytes,
        link: &Link,
    ) -> Option<Value> {
        use Value::{
            Analyser, Attribute, Audio, Buffer, Canvas, Context, ContextName, Decimal, Entries,
            Math, Num, Parent, Source, Stream, Void,
        };
        Some(match (receiver, name, args) {
            (Math, "max", [Num(a), Num(b)]) => Num(if a.total_cmp(b).is_gt() { *a } else { *b }),
            (Math, "min", [Num(a), Num(b)]) => Num(if a.total_cmp(b).is_lt() { *a } else { *b }),
            (Math, "abs", [Num(a)]) => Num(a.abs()),
            (Math, "log10", [Num(1.)]) => Num(0.),
            (Math, "round", [Num(n)]) if *n >= 0. => Num(if n.fract() >= 0.5 {
                n.floor() + 1.
            } else {
                n.floor()
            }),
            (Parent, "setAttribute", [Attribute, Decimal(n)])
                if span == link.write && self.write.is_none() =>
            {
                self.write = Some(*n);
                Void
            }
            (Canvas, "getContext", [ContextName]) => Context,
            (Audio, "createMediaStreamSource", [Stream]) if !self.source => {
                self.source = true;
                Source
            }
            (Audio, "createAnalyser", []) if !self.analyser => {
                self.analyser = true;
                Analyser
            }
            (Source, "connect", [Analyser]) if !self.connected => {
                self.connected = true;
                Analyser
            }
            (Analyser, "getFloatTimeDomainData", [Buffer]) if self.connected && !self.filled => {
                self.filled = true;
                Void
            }
            (Buffer, "entries", []) if self.filled => Entries,
            (Context, "clearRect", [Num(_), Num(_), Num(_), Num(_)])
            | (Context, "beginPath" | "stroke", [])
            | (Context, "moveTo" | "lineTo", [Num(_), Num(_)]) => Void,
            _ => return None,
        })
    }
}
