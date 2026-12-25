use super::{Plan, Value, global};
use oxc_ast::ast::{
    ArrayExpression, ArrayExpressionElement, CallExpression, Expression, StaticMemberExpression,
};
use oxc_semantic::Semantic;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Element {
    Text(u32),
    Number,
    Pair,
    TextPair(u32),
    Unknown,
}

impl Element {
    fn of(v: Value) -> Self {
        match v {
            Value::Number => Self::Number,
            Value::Text(n) => Self::Text(n),
            Value::Dense(d) if d.pair => match d.items {
                Self::Text(n) => Self::TextPair(n),
                _ => Self::Pair,
            },
            _ => Self::Unknown,
        }
    }

    fn value(self) -> Value {
        match self {
            Self::Number => Value::Number,
            Self::Text(n) => Value::Text(n),
            Self::TextPair(n) => Value::Dense(Dense {
                length: 2,
                items: Self::Text(n),
                pair: true,
            }),
            _ => Value::Other,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct Dense {
    length: u32,
    items: Element,
    pair: bool,
}

impl Dense {
    fn new(length: u32, items: Element) -> Self {
        Self {
            length,
            items,
            pair: false,
        }
    }

    pub(super) fn pair_text(self) -> Option<Value> {
        if self.pair
            && let Element::Text(n) = self.items
        {
            return Some(Value::Text(n));
        }
        None
    }

    pub(super) fn numeric(self) -> bool {
        self.items == Element::Number
    }
    pub(super) fn entries(self) -> bool {
        self.length == 0 || matches!(self.items, Element::Pair | Element::TextPair(_))
    }

    fn append(&mut self, count: u32, items: Element) -> Option<()> {
        if count == 0 {
            return Some(());
        }
        self.items = match (self.items, items) {
            (_, item) if self.length == 0 => item,
            (Element::Text(a), Element::Text(b)) => Element::Text(a.max(b)),
            (Element::TextPair(a), Element::TextPair(b)) => Element::TextPair(a.max(b)),
            (Element::Pair, Element::TextPair(_)) | (Element::TextPair(_), Element::Pair) => {
                Element::Pair
            }
            (a, b) if a == b => a,
            _ => Element::Unknown,
        };
        self.length = self.length.checked_add(count).filter(|n| *n <= 65536)?;
        Some(())
    }
}

impl Plan {
    pub(super) fn array(
        &mut self,
        sem: &Semantic<'_>,
        a: &ArrayExpression<'_>,
        next: u8,
    ) -> Option<Value> {
        self.allocations += 1;
        self.properties += a.elements.len();
        let mut data = Dense::new(0, Element::Unknown);
        data.pair = a.elements.len() == 2;
        for item in &a.elements {
            if let ArrayExpressionElement::SpreadElement(spread) = item {
                if !self.collections {
                    return None;
                }
                let Value::Dense(d) = self.expr(sem, &spread.argument, next)? else {
                    return None;
                };
                data.pair = false;
                data.append(d.length, d.items)?;
                self.intrinsic(spread.span)?;
            } else {
                data.append(1, Element::of(self.expr(sem, item.as_expression()?, next)?))?;
            }
        }
        Some(Value::Dense(data))
    }

    fn object_method(
        &mut self,
        sem: &Semantic<'_>,
        c: &CallExpression<'_>,
        method: &str,
        next: u8,
    ) -> Option<Value> {
        let args = c.arguments.as_slice();
        if let [record, key] = args
            && method == "hasOwn"
            && matches!(
                self.expr(sem, record.as_expression()?, next)?,
                Value::Record(_)
            )
            && self
                .expr(sem, key.as_expression()?, next)?
                .text_bound()
                .is_some()
        {
            return Some(Value::Other);
        }
        let [arg] = args else {
            return None;
        };
        let input = self.expr(sem, arg.as_expression()?, next)?;
        if let Value::Dense(d) = input
            && method == "fromEntries"
            && matches!(d.items, Element::TextPair(_))
        {
            self.allocations += 1;
            return Some(Value::Other);
        }
        let Value::Record(n) = input else {
            return None;
        };
        let item = match method {
            "entries" => Element::Pair,
            "keys" => Element::Text(256),
            "values" => Element::Unknown,
            _ => return None,
        };
        self.allocations += 1;
        Some(Value::Dense(Dense::new(n, item)))
    }

    pub(super) fn method(
        &mut self,
        sem: &Semantic<'_>,
        c: &CallExpression<'_>,
        m: &StaticMemberExpression<'_>,
        next: u8,
    ) -> Option<Value> {
        let method = m.property.name.as_str();
        let args = c.arguments.as_slice();
        if global(sem, &m.object, "Math") {
            let arity = match method {
                "abs" | "floor" | "ceil" | "round" | "trunc" | "cos" | "sin" | "sqrt" | "log"
                | "log2" | "tan" | "sign" | "fround" => 1,
                "pow" | "atan2" | "imul" => 2,
                "max" | "min" | "hypot" if args.len() <= 32 => args.len(),
                _ => return None,
            };
            if args.len() != arity {
                return None;
            }
            for arg in args {
                if self.expr(sem, arg.as_expression()?, next)? != Value::Number {
                    return None;
                }
            }
            return Some(Value::Number);
        }
        if self.collections && global(sem, &m.object, "Object") {
            return self.object_method(sem, c, method, next);
        }
        let receiver = self.expr(sem, &m.object, next)?;
        match (receiver, method, args) {
            (Value::Encoder, "encode", [arg])
                if self.browser
                    && matches!(m.object.without_parentheses(),Expression::NewExpression(n) if global(sem,&n.callee,"TextEncoder"))
                    && matches!(self.expr(sem, arg.as_expression()?, next)?, Value::Text(_)) =>
            {
                self.allocations += 1;
                Some(Value::Other)
            }
            (Value::Date, "getTime", []) => Some(Value::Number),
            (Value::Typed, "fill", [arg])
                if self.collections
                    && matches!(m.object.without_parentheses(),Expression::NewExpression(n) if super::eager::typed(sem,&n.callee))
                    && self.expr(sem, arg.as_expression()?, next)? == Value::Number =>
            {
                Some(Value::Typed)
            }
            (Value::Text(n), "trim" | "trimStart" | "trimEnd", []) => Some(Value::Text(n)),
            (Value::Text(n), "split", [arg])
                if self.collections
                    && matches!(self.expr(sem, arg.as_expression()?, next)?, Value::Text(_))
                    && n < 65536 =>
            {
                self.allocations += 1;
                Some(Value::Dense(Dense::new(n + 1, Element::Text(n))))
            }
            (Value::Dense(d), "slice", _) if self.collections && args.len() <= 2 => {
                for arg in args {
                    if self.expr(sem, arg.as_expression()?, next)? != Value::Number {
                        return None;
                    }
                }
                self.allocations += 1;
                Some(Value::Dense(Dense::new(d.length, d.items)))
            }
            (Value::Dense(d), "join", [arg]) if self.collections => {
                let Value::Text(sep) = self.expr(sem, arg.as_expression()?, next)? else {
                    return None;
                };
                let width = d.items.value().text_bound()?.checked_add(sep)?;
                let size = d.length.checked_mul(width)?;
                (size <= 65536).then_some(Value::Text(size))
            }
            (Value::Dense(d), "map" | "filter" | "flatMap", [callback]) if self.collections => {
                let Expression::FunctionExpression(f) =
                    callback.as_expression()?.without_parentheses()
                else {
                    return None;
                };
                let result =
                    self.execute(sem, f, &[d.items.value(), Value::Number, receiver], next)?;
                self.allocations += 1;
                let values = match method {
                    "map" => Dense::new(d.length, Element::of(result)),
                    "filter" => Dense::new(d.length, d.items),
                    "flatMap" => {
                        let Value::Dense(inner) = result else {
                            return None;
                        };
                        let size = d.length.checked_mul(inner.length).filter(|n| *n <= 65536)?;
                        Dense::new(size, inner.items)
                    }
                    _ => return None,
                };
                Some(Value::Dense(values))
            }
            _ => None,
        }
    }
}
