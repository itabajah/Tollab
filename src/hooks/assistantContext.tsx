import { createContext, useContext, type ReactNode } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { AssistantController, AssistantState } from '@/store/assistantController'

const AssistantContext = createContext<AssistantController | null>(null)

/** Stands in where there is no assistant, so that the order of hooks stays the same. */
const noAssistant = createStore<AssistantState>(() => ({
  on: false,
  messages: [],
  busy: false,
  writing: '',
  looking: false,
  problem: null,
  unread: false,
  left: null,
  restUntil: 0,
}))

export function AssistantProvider({
  controller,
  children,
}: {
  controller: AssistantController | null
  children: ReactNode
}) {
  return <AssistantContext.Provider value={controller}>{children}</AssistantContext.Provider>
}

/** The assistant, or null in a build without its address. */
export function useAssistant(): AssistantController | null {
  return useContext(AssistantContext)
}

export function useAssistantState<T>(selector: (state: AssistantState) => T): T {
  return useStore(useContext(AssistantContext)?.store ?? noAssistant, selector)
}
