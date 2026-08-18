import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-[640px] text-center">
        <h1 className="text-[28px] font-semibold leading-tight text-foreground">
          Find Your Perfect Fit
        </h1>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground">
          A deterministic clothing fit evaluation system. Browse a product
          page, check your fit, and get a recommended size with confidence
          scores — no guesswork.
        </p>
        <Link
          href="/profiles"
          className="mt-8 inline-flex h-11 items-center justify-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Manage Profiles
        </Link>
      </div>
    </main>
  );
}
