/// 精確有理數運算（避免浮點誤差，讓微積分結果保持乾淨的分數形式）。
/// 自 Flutter 版 lib/engine/rational.dart 移植。

function gcdBig(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export class Rational {
  private constructor(
    readonly n: bigint,
    readonly d: bigint, // 恆大於 0，且與分子互質
  ) {}

  static int(v: number): Rational {
    return new Rational(BigInt(Math.trunc(v)), 1n);
  }

  static bigInt(n: bigint, d?: bigint): Rational {
    let den = d ?? 1n;
    if (den === 0n) throw new Error('分母不可為零');
    let num = n;
    if (den < 0n) {
      num = -num;
      den = -den;
    }
    const g = gcdBig(num, den);
    if (g > 1n) {
      num /= g;
      den /= g;
    }
    return new Rational(num, den);
  }

  /// 解析整數或小數（例如 "12"、"-3"、"1.5"、"0.25"），保持精確。
  static parse(s: string): Rational {
    s = s.trim();
    if (s.length === 0) throw new Error('空的數字字串');
    let neg = false;
    if (s.startsWith('-')) {
      neg = true;
      s = s.substring(1);
    } else if (s.startsWith('+')) {
      s = s.substring(1);
    }
    let n: bigint;
    let d = 1n;
    const dot = s.indexOf('.');
    if (dot < 0) {
      n = BigInt(s);
    } else {
      const ip = dot === 0 ? '0' : s.substring(0, dot);
      const fp = s.substring(dot + 1);
      if (fp.length === 0) throw new Error('非法數字');
      const scale = 10n ** BigInt(fp.length);
      n = BigInt(ip) * scale + BigInt(fp);
      d = scale;
    }
    if (neg) n = -n;
    return Rational.bigInt(n, d);
  }

  add(o: Rational): Rational {
    return Rational.bigInt(this.n * o.d + o.n * this.d, this.d * o.d);
  }

  sub(o: Rational): Rational {
    return Rational.bigInt(this.n * o.d - o.n * this.d, this.d * o.d);
  }

  mul(o: Rational): Rational {
    return Rational.bigInt(this.n * o.n, this.d * o.d);
  }

  div(o: Rational): Rational {
    if (o.n === 0n) throw new Error('除以零');
    return Rational.bigInt(this.n * o.d, this.d * o.n);
  }

  negate(): Rational {
    return Rational.bigInt(-this.n, this.d);
  }

  /// 整數指數冪；負指數會取倒數。
  pow(k: number): Rational {
    if (k === 0) return Rational.int(1);
    if (k > 0) {
      const kk = BigInt(k);
      return Rational.bigInt(this.n ** kk, this.d ** kk);
    }
    if (this.n === 0n) throw new Error('零的負次冪');
    const kk = BigInt(-k);
    return Rational.bigInt(this.d ** kk, this.n ** kk);
  }

  get isZero(): boolean {
    return this.n === 0n;
  }

  get isOne(): boolean {
    return this.n === 1n && this.d === 1n;
  }

  get isInteger(): boolean {
    return this.d === 1n;
  }

  get isNegative(): boolean {
    return this.n < 0n;
  }

  get sign(): number {
    return this.n < 0n ? -1 : this.n === 0n ? 0 : 1;
  }

  toDouble(): number {
    return Number(this.n) / Number(this.d);
  }

  /// 轉為字串：整數直接顯示，否則顯示分數。
  toString(): string {
    return this.isInteger ? this.n.toString() : this.n.toString() + '/' + this.d.toString();
  }

  equals(o: Rational): boolean {
    return this.n === o.n && this.d === o.d;
  }

  compareTo(o: Rational): number {
    return this.sub(o).sign;
  }
}
