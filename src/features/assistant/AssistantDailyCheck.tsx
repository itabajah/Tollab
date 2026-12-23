import { useEffect } from 'react'
import { formatYmd } from '@/lib/dates'
import { useAssistant, useAssistantState } from '@/hooks/assistantContext'
import { useNow } from '@/hooks/useNow'
import { useSemester } from '@/hooks/useSemester'

/** Has the assistant look at the week when Tollab opens, and on each new day it stays open. */
export function AssistantDailyCheck() {
  const assistant = useAssistant()
  const on = useAssistantState((state) => state.on)
  const today = formatYmd(useNow())
  const semesterId = useSemester()?.id
  useEffect(() => {
    if (on && semesterId) void assistant?.dailyCheck()
  }, [assistant, on, semesterId, today])
  return null
}
