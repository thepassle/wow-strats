export function createTacticHistory<T>(
  read: () => { data: T; content: string },
  restore: (previous: T, current: T) => void,
) {
  const stack: { data: T; content: string }[] = [];

  return {
    checkpoint() {
      const state = read();
      if (stack.at(-1)?.content === state.content) {
        stack[stack.length - 1] = state;
        return;
      }
      stack.push(state);
      if (stack.length > 50) stack.shift();
    },
    undo() {
      const current = read();
      let previous = stack.pop();
      while (previous && previous.content === current.content) previous = stack.pop();
      if (previous) restore(previous.data, current.data);
    },
    clear() {
      stack.length = 0;
    },
  };
}
