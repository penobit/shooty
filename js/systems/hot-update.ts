/** Keep the running animation loop while replacing its stateless update coordinator. */
export function createUpdateHandler(initialUpdate: (dt: number) => void): {
  run: (dt: number) => void;
  replace: (update: (dt: number) => void) => void;
} {
  let update = initialUpdate;
  return {
    run: (dt) => update(dt),
    replace: (nextUpdate) => {
      update = nextUpdate;
    },
  };
}
