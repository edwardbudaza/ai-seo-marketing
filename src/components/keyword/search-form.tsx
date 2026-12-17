"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { CountryGroups } from "@/lib/engines/markets";
import { LANGUAGES, keywordInputSchema } from "@/lib/keyword/schema";

type FieldName = "keyword" | "language" | "country";
type FieldErrors = Partial<Record<FieldName, string>>;

const STARTERS = [
  "project management app",
  "email marketing for small shops",
  "accounting software",
];

export function SearchForm({
  countries,
  defaults,
}: {
  countries: CountryGroups;
  defaults?: { keyword?: string; language?: string; country?: string };
}) {
  const router = useRouter();
  const [keyword, setKeyword] = useState(defaults?.keyword ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = keywordInputSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        next[issue.path[0] as FieldName] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setPending(true);

    try {
      const response = await fetch("/api/keyword-research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const body = (await response.json().catch(() => null)) as {
        id?: string;
        message?: string;
        fieldErrors?: Partial<Record<FieldName, string[]>>;
      } | null;

      if (response.status === 401) {
        router.replace("/sign-in");
        return;
      }
      if (!response.ok || !body?.id) {
        if (body?.fieldErrors) {
          const next: FieldErrors = {};
          for (const [name, messages] of Object.entries(body.fieldErrors)) {
            next[name as FieldName] = messages?.[0];
          }
          setErrors(next);
        }
        setFormError(body?.message ?? "We couldn't start the research. Try again.");
        setPending(false);
        return;
      }
      // Stay "pending" until the navigation completes.
      router.push(`/reports/${body.id}`);
    } catch {
      setFormError("Network problem. Check your connection and try again.");
      setPending(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4">
        <form
          onSubmit={onSubmit}
          noValidate
          className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start"
        >
          <div className="space-y-2">
            <Label htmlFor="keyword">Keyword</Label>
            <Input
              id="keyword"
              name="keyword"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="e.g. accounting software"
              autoComplete="off"
              aria-invalid={!!errors.keyword}
            />
            {errors.keyword && (
              <p role="alert" className="text-sm text-destructive">{errors.keyword}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="language">Language</Label>
            <NativeSelect
              id="language"
              name="language"
              defaultValue={defaults?.language ?? "en"}
              aria-invalid={!!errors.language}
            >
              {Object.entries(LANGUAGES).map(([code, name]) => (
                <option key={code} value={code}>{name}</option>
              ))}
            </NativeSelect>
            {errors.language && (
              <p role="alert" className="text-sm text-destructive">{errors.language}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="country">Country</Label>
            <NativeSelect
              id="country"
              name="country"
              defaultValue={defaults?.country ?? "ZA"}
              aria-invalid={!!errors.country}
            >
              <optgroup label="Popular">
                {countries.popular.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.flag} {country.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="All countries">
                {countries.other.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.flag} {country.name}
                  </option>
                ))}
              </optgroup>
            </NativeSelect>
            {errors.country && (
              <p role="alert" className="text-sm text-destructive">{errors.country}</p>
            )}
          </div>

          {/* md:mt-7 lines the button up with the inputs (label height + gap) */}
          <Button type="submit" disabled={pending} className="md:mt-7">
            {pending ? "Starting…" : "Research"}
          </Button>
        </form>

        {formError && (
          <p role="alert" className="text-sm text-destructive">{formError}</p>
        )}

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Try:</span>
          {STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() => setKeyword(starter)}
              className="rounded-full border border-input px-3 py-1 text-xs transition-colors hover:bg-accent"
            >
              {starter}
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
