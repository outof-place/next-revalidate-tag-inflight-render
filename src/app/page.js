// Prerendered page whose only data is a tagged fetch against the test-controlled data server.
export default async function Page() {
  const res = await fetch(`${process.env.DATA_URL}/data`, {
    cache: 'force-cache',
    next: { tags: ['data'] },
  });
  const { version } = await res.json();
  return <main id="v">version={version}</main>;
}
