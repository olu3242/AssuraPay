import { notFound } from 'next/navigation';
import { recordType } from '../../../lib/record-reads';
import { withPageIdentity } from '../../../lib/protected-page';
import { LifecycleRecords } from '../../components/lifecycle-records';
export default withPageIdentity(async function RecordListPage({ params }: {
    params: Promise<{
        type: string;
    }>;
}) {
    const resolvedparams = await params;
    const definition = recordType(resolvedparams.type);
    if (!definition)
        notFound();
    return <main className="shell"><p className="eyebrow">{definition.title}</p><h1>{definition.title} records</h1><p>Records available to your active workspace and permissions.</p><LifecycleRecords types={[definition.id]} revision={0}/></main>;
});
