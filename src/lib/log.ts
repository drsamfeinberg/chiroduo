export function logOperational(route: string, status: number): void {
  console.info(
    JSON.stringify({
      ts: new Date().toISOString(),
      route,
      status,
    }),
  );
}
