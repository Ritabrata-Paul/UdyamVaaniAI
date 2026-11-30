"use client";

import { useEffect } from "react";
import { hasAuthLinkError } from "../lib/auth-link";

export default function AuthCallbackRedirect() {
  useEffect(() => {
    const { search, hash } = window.location;
    const query = new URLSearchParams(search);
    const fragment = new URLSearchParams(hash.slice(1));
    if (fragment.has("access_token") || query.has("code") || hasAuthLinkError(search, hash)) {
      window.location.replace("/workspace" + search + hash);
    }
  }, []);

  return null;
}
