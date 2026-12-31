export function tileOrigin(template = "") {
  try {
    const url = new URL(template);
    const host = url.hostname.toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port === "0" ||
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
      host.includes(":") ||
      !/^[a-z0-9.-]+$/i.test(host) ||
      !["{z}", "{x}", "{y}"].every((k) => template.includes(k))
    )
      return "";
    return url.origin;
  } catch {
    return "";
  }
}
