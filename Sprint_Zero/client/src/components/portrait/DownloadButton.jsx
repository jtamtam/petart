// Downloads the full-resolution PNG exactly as stored (petart-portrait.png).
import { useState } from 'react';
import { toast } from 'sonner';
import { DownloadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useApi } from '@/api/useApi.js';

export default function DownloadButton({ portraitId }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      await api.downloadPortrait(portraitId);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" size="lg" className="h-11 px-5" onClick={download} disabled={busy} data-testid="download-button">
      {busy ? <Spinner /> : <DownloadIcon />}
      Download
    </Button>
  );
}
