import { notFound } from 'next/navigation';
import { getIncident, getReadings, getLatestResearch } from '@/lib/db';
import { CaseView } from '@/components/case/CaseView';

export default async function CasePage(props: {
  params: Promise<{ id: string }> | { id: string };
}) {
  const resolvedParams = await props.params;
  const id = resolvedParams?.id;

  if (!id) {
    notFound();
  }

  const result = await getIncident(id);
  if (!result) {
    notFound();
  }

  // Fetch independent data concurrently instead of sequentially
  const [readings, research] = await Promise.all([
    getReadings(result.incident.stationId, result.incident.pollutant, 30),
    getLatestResearch(id),
  ]);

  return (
    <CaseView
      initialIncident={result.incident}
      initialEvents={result.events}
      initialAnalysis={result.analysis}
      initialResearch={research}
      readings={readings}
    />
  );
}
