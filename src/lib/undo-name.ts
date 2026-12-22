// What Undo or Redo is about to change, by name, so the whisper can say "Undid: Warmer" instead of a bare "Undone".
// The log is newest first and holds Undo and Redo entries too; replaying it oldest first gives the two stacks.
export function undoTarget(log: readonly { text: string }[], redo: boolean): string | null {
  const done: string[] = [], undone: string[] = []
  for (let i = log.length - 1; i >= 0; i--) {
    const t = log[i]!.text
    if (t === 'Undo') { const x = done.pop(); if (x !== undefined) undone.push(x) }
    else if (t === 'Redo') { const x = undone.pop(); if (x !== undefined) done.push(x) }
    else { done.push(t); undone.length = 0 }
  }
  return (redo ? undone[undone.length - 1] : done[done.length - 1]) ?? null
}
