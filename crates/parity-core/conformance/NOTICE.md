# Conformance corpus attribution

The primitive assertions identified by `test262_path` in `primitive-cases.json` are adapted from these Test262 files at revision `a0d14da652463c0e3f2c8503d0f164a39ba6787d`:

- `test/built-ins/Math/max/zeros.js`: Copyright (C) 2016 The V8 Project authors. All rights reserved.
- `test/built-ins/Math/max/S15.8.2.11_A2.js`: Copyright 2009 the Sputnik authors. All rights reserved.
- `test/language/expressions/bitwise-and/S11.10.1_A3_T2.1.js`: Copyright 2009 the Sputnik authors. All rights reserved.
- `test/language/expressions/bitwise-and/S11.10.1_A3_T2.4.js`: Copyright 2009 the Sputnik authors. All rights reserved.

These portions are governed by the BSD license reproduced in [LICENSE-test262.txt](LICENSE-test262.txt), including its copyright notice, conditions and disclaimer. Only primitive, two-argument assertions are adapted. Three-argument Math.max, boxed primitives and other excluded assertions are not represented as supported Parity behavior.

Other golden cases were written from the cited ECMA-262 algorithms. Engine source was read for comparison; no V8 or JavaScriptCore implementation code was copied into Parity. V8 uses BSD licensing and JavaScriptCore files carry LGPL notices; their implementations are references, not bundled dependencies or proof axioms.
