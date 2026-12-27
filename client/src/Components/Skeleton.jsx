export function Skeleton({ className = "" }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-[shimmer_1.8s_linear_infinite] rounded-lg bg-gradient-to-r from-gray-100 via-gray-200 to-gray-100 bg-[length:200%_100%] motion-reduce:animate-pulse ${className}`}
    />
  );
}

function HeaderSkeleton() {
  return (
    <div className="flex h-16 items-center justify-between border-b border-gray-200 bg-white px-4 sm:px-6">
      <span className="text-xl font-bold tracking-tight text-orange-500">
        ARN.IO
      </span>
      <div className="hidden items-center gap-5 sm:flex">
        <Skeleton className="h-3.5 w-12" />
        <Skeleton className="h-3.5 w-16" />
        <Skeleton className="h-8 w-8 rounded-full" />
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <HeaderSkeleton />
      <div className="flex h-[calc(100vh-64px)]">
        <aside className="hidden w-72 flex-col border-r border-gray-200 bg-gray-50 p-4 md:flex">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-2.5 w-16" />
            </div>
          </div>
          <Skeleton className="mt-5 h-9 w-full" />
          <div className="mt-6 space-y-3">
            <Skeleton className="h-2.5 w-16" />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3 rounded-lg p-2">
                <Skeleton className="h-12 w-8 rounded" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-4/5" />
                  <Skeleton className="h-2 w-full" />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 space-y-3">
            <Skeleton className="h-2.5 w-14" />
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 rounded-lg p-2">
                <Skeleton className="h-12 w-8 rounded" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-2.5 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </aside>

        <main className="flex-1 overflow-y-auto bg-gray-50 p-4 sm:p-8">
          <div className="mx-auto max-w-5xl">
            <div className="flex items-center justify-between">
              <div className="space-y-2.5">
                <Skeleton className="h-6 w-52" />
                <Skeleton className="h-3.5 w-40" />
              </div>
              <Skeleton className="h-9 w-24" />
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded-xl border border-gray-200 bg-white p-4"
                >
                  <Skeleton className="h-7 w-12" />
                  <Skeleton className="mt-3 h-3 w-16" />
                </div>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-gray-200 bg-white p-4 sm:col-span-2">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="mt-4 h-2.5 w-full" />
              </div>
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="mt-3 h-6 w-10" />
              </div>
            </div>

            <Skeleton className="mt-9 h-5 w-40" />
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="flex gap-4 rounded-xl border border-gray-200 bg-white p-4"
                >
                  <Skeleton className="h-20 w-14 rounded-lg" />
                  <div className="flex-1 space-y-2.5 py-1">
                    <Skeleton className="h-3.5 w-4/5" />
                    <Skeleton className="h-3 w-1/2" />
                    <Skeleton className="mt-3 h-1.5 w-full" />
                  </div>
                </div>
              ))}
            </div>

            <Skeleton className="mt-9 h-5 w-48" />
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                <div key={i}>
                  <Skeleton className="aspect-[2/3] w-full rounded-xl" />
                  <Skeleton className="mt-2.5 h-3 w-4/5" />
                  <Skeleton className="mt-2 h-2.5 w-1/2" />
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export function ChapterSkeleton() {
  const paragraph = ["w-full", "w-11/12", "w-full", "w-4/5"];
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-10">
      <Skeleton className="h-5 w-20 rounded-full" />
      <Skeleton className="mt-4 h-7 w-2/3" />
      <Skeleton className="mt-3 h-4 w-24" />
      <div className="my-7 h-px bg-gray-200" />
      <div className="space-y-5">
        {[0, 1, 2].map((block) => (
          <div key={block} className="space-y-3">
            {paragraph.map((width, i) => (
              <Skeleton key={i} className={`h-3.5 ${width}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChatSkeleton() {
  return (
    <div className="flex justify-start">
      <div className="max-w-[90%] space-y-2.5 rounded-2xl rounded-bl-sm border border-gray-200 bg-white px-4 py-3 sm:max-w-[80%]">
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-3 w-64 max-w-full" />
        <Skeleton className="h-3 w-40" />
      </div>
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <HeaderSkeleton />
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-6 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <Skeleton className="h-28 w-full rounded-none sm:h-36" />
          <div className="px-6 pb-6">
            <Skeleton className="-mt-10 h-20 w-20 rounded-full border-4 border-white sm:-mt-14 sm:h-28 sm:w-28" />
            <Skeleton className="mt-4 h-6 w-44" />
            <Skeleton className="mt-2 h-3.5 w-56" />
            <Skeleton className="mt-3 h-3 w-32" />
          </div>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-xl border border-gray-200 bg-white p-4 text-center"
            >
              <Skeleton className="mx-auto h-7 w-12" />
              <Skeleton className="mx-auto mt-2 h-3 w-20" />
            </div>
          ))}
        </div>

        <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-2">
          <div className="grid grid-cols-3 gap-1">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <Skeleton className="h-5 w-36" />
          <div className="mt-6 space-y-5">
            {[0, 1, 2].map((i) => (
              <div key={i}>
                <Skeleton className="h-3 w-24" />
                <Skeleton className="mt-2 h-10 w-full" />
              </div>
            ))}
            <Skeleton className="h-10 w-32" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminSkeleton() {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <HeaderSkeleton />
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-6 flex items-center justify-between">
          <div className="space-y-2.5">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-3.5 w-48" />
          </div>
          <Skeleton className="h-7 w-16 rounded-full" />
        </div>

        <div className="mb-6 flex gap-1 rounded-xl border border-gray-200 bg-white p-1">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 flex-1" />
          ))}
        </div>

        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-xl border border-gray-200 bg-white p-4"
            >
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-3 h-7 w-12" />
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <Skeleton className="h-5 w-36" />
          <div className="mt-5 space-y-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <Skeleton className="h-9 w-9 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-2.5 w-1/2" />
                </div>
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
