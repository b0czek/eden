export const read = (url) =>
  fetch(url).then(
    (response) => (response.ok ? response.text() : "refused"),
    () => "refused",
  );
export const own = await read(new URL("./own.txt", import.meta.url));
