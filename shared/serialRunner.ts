const ignoreOutcome = () => undefined;

export function createSerialRunner(task: () => Promise<void>): () => Promise<void> {
  let active: Promise<void> | null = null;
  let followUp: Promise<void> | null = null;

  const start = (): Promise<void> => {
    const run = task();
    active = run;
    const clearActive = () => {
      if (active === run) active = null;
    };
    run.then(clearActive, clearActive);
    return run;
  };

  return () => {
    if (followUp) return followUp;
    if (!active) return start();
    const next = active.then(ignoreOutcome, ignoreOutcome).then(() => {
      followUp = null;
      return start();
    });
    followUp = next;
    return next;
  };
}
