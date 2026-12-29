import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full rounded-xl bg-white border border-[#DCE7DF] p-8 text-center space-y-4">
        <h1 className="font-serif text-3xl font-semibold text-[#103C32]">Page not found</h1>
        <p className="text-sm text-[#4A5F55]">
          The page you are looking for does not exist or may have moved.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/"
            className="px-5 py-2.5 rounded-full bg-[#103C32] text-white text-sm font-semibold hover:bg-[#0c2f27] transition"
          >
            Back to home
          </Link>
          <Link
            href="/overview"
            className="px-5 py-2.5 rounded-full border border-[#DCE7DF] text-[#103C32] text-sm font-medium hover:bg-[#F3F7F4] transition"
          >
            Go to overview
          </Link>
        </div>
      </div>
    </div>
  );
}

