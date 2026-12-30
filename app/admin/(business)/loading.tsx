import { PageLoading } from "@/components/shared/PageLoading";

// Instant loading screen for every page in this area (lets Next.js prepare pages ahead of the click).
export default function Loading() {
  return <PageLoading />;
}
