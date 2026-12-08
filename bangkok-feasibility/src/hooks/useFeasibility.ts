import { useEffect, useState } from 'react'
import type { ZoneRules } from '../types/rules'
import { runFeasibility } from '../engine/runFeasibility'
import type { FeasibilityInput, FeasibilityResult } from '../engine/types'

const DEBOUNCE_MS = 150

export function useFeasibility(
  input: FeasibilityInput | null,
  rules: ZoneRules | null,
): FeasibilityResult | null {
  const [result, setResult] = useState<FeasibilityResult | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!input || !rules || input.zoneCode !== rules.zoneCode) {
        setResult(null)
        return
      }
      setResult(runFeasibility(input, rules))
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [input, rules])

  return result
}
