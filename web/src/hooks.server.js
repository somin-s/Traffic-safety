export async function handle({ event, resolve }) {
  const incoming = event.request.headers.get("x-request-id");
  event.locals.id =
    incoming && /^[\w.-]{1,80}$/.test(incoming)
      ? incoming
      : crypto.randomUUID();
  const response = await resolve(event);
  response.headers.set("x-request-id", event.locals.id);
  return response;
}
