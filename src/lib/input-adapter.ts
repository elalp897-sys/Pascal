export interface AdaptedInput {
  source: string;
  count: number;
}

/**
 * A deliberately small pre-compiler adapter for console input in the browser.
 * It supports scalar Read/ReadLn calls only. The pas2js browser RTL used by this
 * project does not provide a normal interactive stdin stream.
 */
function maskPascalNonCode(source: string): string {
  const chars = source.split('');
  const blank = (index: number) => {
    if (chars[index] !== '\n' && chars[index] !== '\r') chars[index] = ' ';
  };

  for (let i = 0; i < source.length; i += 1) {
    // Recognize comments before looking for quotes so apostrophes inside comments
    // (for example: // don't call ReadLn here) cannot hide later source code.
    if (source[i] === '{') {
      let depth = 1;
      blank(i);
      i += 1;
      while (i < source.length && depth > 0) {
        if (source[i] === '{') depth += 1;
        if (source[i] === '}') depth -= 1;
        blank(i);
        i += 1;
      }
      i -= 1;
      continue;
    }

    if (source[i] === '(' && source[i + 1] === '*') {
      blank(i);
      blank(i + 1);
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === ')')) {
        blank(i);
        i += 1;
      }
      if (i < source.length) {
        blank(i);
        blank(i + 1);
        i += 1;
      }
      continue;
    }

    if (source[i] === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n' && source[i] !== '\r') {
        blank(i);
        i += 1;
      }
      i -= 1;
      continue;
    }

    // Pascal string literals use single quotes; doubled quotes escape an apostrophe.
    if (source[i] === "'") {
      blank(i);
      i += 1;
      while (i < source.length) {
        blank(i);
        if (source[i] === "'") {
          if (source[i + 1] === "'") {
            blank(i + 1);
            i += 2;
            continue;
          }
          break;
        }
        i += 1;
      }
    }
  }
  return chars.join('');
}

export function hasConsoleInput(source: string): boolean {
  const codeMask = maskPascalNonCode(source);
  const identifier = /[a-z_]\w*/gi;
  let token: RegExpExecArray | null;
  while ((token = identifier.exec(codeMask)) !== null) {
    if (token[0].toLowerCase() !== 'read' && token[0].toLowerCase() !== 'readln') continue;
    let open = token.index + token[0].length;
    while (/\s/.test(codeMask[open] ?? '')) open += 1;
    if (codeMask[open] === '(') return true;
  }
  return false;
}

export function adaptConsoleInput(source: string, input: string): AdaptedInput {
  const lines = input.replace(/\r/g, '').split('\n');
  let lineIndex = 0;
  let tokenIndex = 0;
  let count = 0;
  const codeMask = maskPascalNonCode(source);
  const declarations = codeMask.matchAll(/(?:\bvar\b|[;\n\r])\s*([a-z_]\w*(?:\s*,\s*[a-z_]\w*)*)\s*:\s*(integer|longint|smallint|byte|word|real|double|boolean|string|char)\b/gi);
  const variableTypes = new Map<string, string>();
  const arrayElementTypes = new Map<string, string>();
  const arrayDeclarations = codeMask.matchAll(/\b([a-z_]\w*)\s*:\s*array\s*\[[^\]]+\]\s*of\s*(integer|longint|smallint|byte|word|real|double|boolean|string|char)\b/gi);

  for (const match of declarations) {
    const names = match[1].split(',').map((name) => name.trim().toLowerCase());
    for (const name of names) variableTypes.set(name, match[2].toLowerCase());
  }
  for (const match of arrayDeclarations) arrayElementTypes.set(match[1].toLowerCase(), match[2].toLowerCase());

  const typeOf = (target: string): string => {
    const match = /^([a-z_]\w*)(?:\s*\[\s*[^\]\r\n]+\s*\])?$/i.exec(target.trim());
    if (!match) {
      throw new Error('Ввод поддерживает простые имена переменных и обращения к элементам одномерных массивов, например values[i].');
    }
    const name = match[1].toLowerCase();
    const isArrayElement = target.includes('[');
    const type = isArrayElement ? arrayElementTypes.get(name) : variableTypes.get(name);
    if (!type) {
      throw new Error(`Не удалось определить тип ${isArrayElement ? 'массива' : 'переменной'} ${match[1]}. Объяви её в разделе var и используй поддерживаемый скалярный тип.`);
    }
    return type;
  };

  const tokensForCurrentLine = () => (lines[lineIndex] ?? '').trim().split(/\s+/).filter(Boolean);
  const nextToken = (variable: string): string => {
    while (lineIndex < lines.length) {
      const tokens = tokensForCurrentLine();
      if (tokenIndex < tokens.length) return tokens[tokenIndex++];
      lineIndex += 1;
      tokenIndex = 0;
    }
    throw new Error(`Не хватает входных данных для переменной ${variable}. Добавь значение в поле «Входные данные».`);
  };

  const toPascalLiteral = (variable: string, rawValue: string): string => {
    const target = variable.trim();
    const type = typeOf(target);
    const value = rawValue.trim();
    if (/^(integer|longint|smallint|byte|word)$/.test(type)) {
      if (!/^[+-]?\d+$/.test(value)) throw new Error(`Для ${variable} нужен целый числовой ввод, получено: «${rawValue}».`);
      const limits: Record<string, [number, number]> = { integer: [-2147483648, 2147483647], longint: [-2147483648, 2147483647], smallint: [-32768, 32767], byte: [0, 255], word: [0, 65535] };
      const number = Number(value);
      const [min, max] = limits[type];
      if (!Number.isSafeInteger(number) || number < min || number > max) throw new Error(`Значение ${variable} должно быть в диапазоне от ${min} до ${max}.`);
      return `${variable.trim()} := ${value}`;
    }
    if (/^(real|double)$/.test(type)) {
      if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(value)) throw new Error(`Для ${variable} нужно вещественное число, получено: «${rawValue}».`);
      return `${target} := ${value.replace(',', '.')}`;
    }
    if (type === 'boolean') {
      if (!/^(true|false)$/i.test(value)) throw new Error(`Для ${variable} введите true или false.`);
      return `${target} := ${value.toLowerCase()}`;
    }
    if (type === 'char') {
      if ([...rawValue].length !== 1) throw new Error(`Для ${variable} типа Char нужен ровно один символ.`);
      return `${target} := '${rawValue.replace(/'/g, "''")}'`;
    }
    return `${target} := '${rawValue.replace(/'/g, "''")}'`;
  };

  const replacements: Array<{ start: number; end: number; value: string }> = [];
  const identifier = /[a-z_]\w*/gi;
  let token: RegExpExecArray | null;

  while ((token = identifier.exec(codeMask)) !== null) {
    const command = token[0].toLowerCase();
    if (command !== 'read' && command !== 'readln') continue;
    let open = token.index + token[0].length;
    while (/\s/.test(codeMask[open] ?? '')) open += 1;
    if (codeMask[open] !== '(') continue;

    let depth = 1;
    let close = open + 1;
    while (close < codeMask.length && depth > 0) {
      if (codeMask[close] === '(') depth += 1;
      if (codeMask[close] === ')') depth -= 1;
      close += 1;
    }
    if (depth !== 0) continue; // Let the Pascal compiler report the malformed call.

    const maskedArgs = codeMask.slice(open + 1, close - 1);
    const variables = maskedArgs.split(',').map((name) => name.trim()).filter(Boolean);
    if (variables.length === 0 || variables.some((name) => !/^([a-z_]\w*)(?:\s*(?:\[[^\r\n\]]+\]))?$/i.test(name))) {
      throw new Error('Read и ReadLn принимают простые имена переменных или элементы одномерных массивов: ReadLn(age), ReadLn(values[i]).');
    }

    const isReadLn = command === 'readln';
    const assignments = variables.map((variable) => {
      let value: string;
      if (isReadLn && variables.length === 1 && typeOf(variable) === 'string') {
        if (lineIndex >= lines.length) throw new Error(`Не хватает входных данных для переменной ${variable}.`);
        const line = lines[lineIndex] ?? '';
        value = tokenIndex === 0 ? line : tokensForCurrentLine().slice(tokenIndex).join(' ');
      } else {
        value = nextToken(variable);
      }
      count += 1;
      return toPascalLiteral(variable, value);
    });

    if (isReadLn) {
      lineIndex += 1;
      tokenIndex = 0;
    }
    replacements.push({ start: token.index, end: close, value: assignments.join(';\n') });
    identifier.lastIndex = close;
  }

  let transformed = source;
  for (const replacement of replacements.reverse()) {
    transformed = transformed.slice(0, replacement.start) + replacement.value + transformed.slice(replacement.end);
  }
  return { source: transformed, count };
}
