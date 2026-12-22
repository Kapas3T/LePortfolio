import { afterEach, expect, test } from "vitest";
import { env } from "./env";

const saved = process.env.PUBLIC_URL;
afterEach(() => {
  if (saved === undefined) delete process.env.PUBLIC_URL;
  else process.env.PUBLIC_URL = saved;
});

// Links are built as `${publicUrl}/…`: a slash at the end would make "//" and break the OAuth redirect_uri.
test("PUBLIC_URL loses its trailing slashes, and defaults to the local server", () => {
  for (const value of ["https://kapas3t.com", "https://kapas3t.com/", "https://kapas3t.com//"]) {
    process.env.PUBLIC_URL = value;
    expect(env.publicUrl).toBe("https://kapas3t.com");
  }
  delete process.env.PUBLIC_URL;
  expect(env.publicUrl).toBe("http://localhost:3000");
});
