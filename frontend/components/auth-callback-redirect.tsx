"use client";

import { useEffect } from "react";

export default function AuthCallbackRedirect() {
  useEffect(() => {
    const { search, hash } = window.location;
    const query = new URLSearchParams(search);
    const fragment = new URLSearchParams(hash.slice(1));
    if (fragment.has("access_token") || fragment.has("error") || query.has("code") || query.has("error_code")) {
      window.location.replace("/workspace" + search + hash);
    }
  }, []);

  return null;
}
