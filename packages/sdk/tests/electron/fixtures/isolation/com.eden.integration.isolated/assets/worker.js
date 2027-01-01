/** Read each URL in every way that a worker has. */
self.onmessage = async ({ data: urls }) => {
  const read = {};
  for (const [name, url] of Object.entries(urls)) {
    read[`fetch ${name}`] = await fetch(url).then(
      async (response) => (response.ok ? response.text() : "refused"),
      () => "refused",
    );
    try {
      importScripts(url);
      read[`import ${name}`] = "ran";
    } catch {
      read[`import ${name}`] = "refused";
    }
  }
  postMessage(read);
};
