import { useMutation } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import type { DateRange } from '../lib/dates'
import { errorText } from '../lib/types'
import { Banner, Button } from '../ui/primitives'
import { useToast } from '../ui/toast'
import { exportReport } from './exportReport'

export function ExportButton({
  range,
  branchId,
  branchName,
}: {
  range: DateRange | null
  branchId: string | null
  branchName: string
}) {
  const toast = useToast()
  const download = useMutation({
    mutationFn: () => {
      if (!range || !branchId) throw new Error('Choose a start date and an end date.')
      return exportReport(range, branchId, branchName)
    },
    onSuccess: () => toast('Excel file downloaded'),
  })

  return (
    <div className="space-y-3">
      <Button tone="quiet" disabled={!range || !branchId || download.isPending} onClick={() => download.mutate()}>
        <Download size={16} aria-hidden />
        {download.isPending ? 'Preparing…' : 'Export to Excel'}
      </Button>
      {download.error ? <Banner>{errorText(download.error)}</Banner> : null}
    </div>
  )
}
