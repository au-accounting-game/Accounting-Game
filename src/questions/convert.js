// Converters from API question rows to the shapes each game already uses.

export function questionsToTermColumns(rows, { tutorial = false } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const columns = {};
  for (const row of rows) {
    const { category, points } = row.answer;
    const name = tutorial ? `${row.prompt} - ${category}` : row.prompt;
    (columns[category] ||= []).push({ name, points });
  }
  return columns;
}

export function questionsToEasyRows(rows) {
  return (rows || []).map((r) => ({
    question: r.prompt,
    correctAnswer: r.answer.value,
  }));
}

export function questionsToEffectRows(rows, { withNetIncome } = {}) {
  return (rows || []).map((r) => {
    const { Asset, Liability, SE, NI } = r.answer;
    const correct = { Asset, Liability, SE };
    if (withNetIncome) correct.NI = NI;
    return { question: r.prompt, correct };
  });
}

// The converted bank when it has questions, otherwise the spreadsheet's columns.
export function termColumnsFor(bankRows, sheetColumns, opts) {
  return questionsToTermColumns(bankRows, opts) ?? sheetColumns;
}
