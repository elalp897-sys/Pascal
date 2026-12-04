import { describe, expect, it } from 'vitest';
import { adaptConsoleInput, hasConsoleInput } from './input-adapter';

describe('adaptConsoleInput', () => {
  it('adapts a single integer ReadLn', () => {
    const result = adaptConsoleInput('var x: integer; begin ReadLn(x); Writeln(x); end.', '42');
    expect(result.source).toContain('x := 42;');
    expect(result.count).toBe(1);
  });

  it('adapts multiple scalar values in one ReadLn call', () => {
    const result = adaptConsoleInput('var a, b: integer; begin ReadLn(a, b); end.', '12 34');
    expect(result.source).toContain('a := 12;');
    expect(result.source).toContain('b := 34');
    expect(result.count).toBe(2);
  });

  it('keeps spaces in a string ReadLn value', () => {
    const result = adaptConsoleInput('var name: string; begin ReadLn(name); end.', 'Alex Morgan');
    expect(result.source).toContain("name := 'Alex Morgan'");
  });

  it('validates integer input', () => {
    expect(() => adaptConsoleInput('var x: integer; begin ReadLn(x); end.', 'hello')).toThrow('нужен целый числовой ввод');
  });

  it('validates boolean input', () => {
    expect(() => adaptConsoleInput('var active: boolean; begin ReadLn(active); end.', 'yes')).toThrow('введите true или false');
  });

  it('does not rewrite ReadLn written inside comments or text', () => {
    const source = "program CommentDemo; begin { ReadLn(fake); } Writeln('Use ReadLn(name) here'); // ReadLn(commented)\nend.";
    const result = adaptConsoleInput(source, '');
    expect(result.source).toBe(source);
    expect(result.count).toBe(0);
  });

  it('continues reading code after an apostrophe in a comment', () => {
    const source = "program CommentDemo; var x: integer; begin // don't call ReadLn in this comment\nReadLn(x); Writeln(x); end.";
    const result = adaptConsoleInput(source, '17');
    expect(result.source).toContain('x := 17;');
  });

  it('validates the range of small integer types', () => {
    expect(() => adaptConsoleInput('var x: byte; begin ReadLn(x); end.', '300')).toThrow('диапазоне');
  });

  it('reports missing values clearly', () => {
    expect(() => adaptConsoleInput('var a, b: integer; begin ReadLn(a, b); end.', '10')).toThrow('Не хватает входных данных');
  });

  it('accepts Read with simple scalar identifiers', () => {
    const result = adaptConsoleInput('var age: integer; begin Read(age); Writeln(age); end.', '18');
    expect(result.source).toContain('age := 18;');
    expect(result.count).toBe(1);
  });

  it('accepts case-insensitive ReadLn with two scalar identifiers', () => {
    const result = adaptConsoleInput('var a, b: integer; begin readln(a, b); end.', '7 9');
    expect(result.source).toContain('a := 7;');
    expect(result.source).toContain('b := 9');
    expect(result.count).toBe(2);
  });

  it('detects executable input calls but ignores comments and strings', () => {
    expect(hasConsoleInput("begin ReadLn(age); end.")).toBe(true);
    expect(hasConsoleInput("begin Write('ReadLn(age)'); { ReadLn(age); } end.")).toBe(false);
  });

  it('supports input into a statically indexed array element', () => {
    const result = adaptConsoleInput('var values: array[1..3] of integer; begin ReadLn(values[1]); end.', '25');
    expect(result.source).toContain('values[1] := 25;');
    expect(result.count).toBe(1);
  });

  it('supports input into an array element using a variable index', () => {
    const result = adaptConsoleInput('var i: integer; values: array[1..3] of integer; begin i := 2; ReadLn(values[i]); end.', '31');
    expect(result.source).toContain('values[i] := 31;');
    expect(result.count).toBe(1);
  });

  it('rejects expressions as ReadLn arguments', () => {
    expect(() => adaptConsoleInput('var a: integer; begin ReadLn(a + 1); end.', '12')).toThrow('элементы одномерных массивов');
  });

});
