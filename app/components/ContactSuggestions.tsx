import { useEffect, useId, useState } from "react";
import { contactsApi } from "~/services/api";
/** Suggestions stay mailbox-scoped, never include hidden contacts, and never send mail. */
export function useContactSuggestions(
  mailbox: string | undefined,
  value: string,
) {
  const id = useId();
  const [addresses, setAddresses] = useState<
    { value: string; label: string }[]
  >([]);
  useEffect(() => {
    let canceled = false;
    setAddresses([]);
    const cut = Math.max(value.lastIndexOf(","), value.lastIndexOf(";")) + 1;
    const prefix = value.slice(cut).trim();
    if (!mailbox || prefix.length < 2) return;
    const timer = setTimeout(() => {
      contactsApi
        .list(mailbox, { query: prefix, view: "active", page: "1" })
        .then((data) => {
          if (!canceled)
            setAddresses(
              data.contacts
                .slice(0, 10)
                .map((c) => ({
                  value: value.slice(0, cut) + (cut ? " " : "") + c.email,
                  label: c.name || c.email,
                })),
            );
        })
        .catch(() => {
          /* Suggestions are optional; manual entry remains available. */
        });
    }, 200);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [mailbox, value]);
  return {
    id,
    options: (
      <datalist id={id}>
        {addresses.map((v) => (
          <option key={v.value} value={v.value}>
            {v.label}
          </option>
        ))}
      </datalist>
    ),
  };
}
