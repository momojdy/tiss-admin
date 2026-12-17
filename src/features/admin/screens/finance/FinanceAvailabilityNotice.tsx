import { Txt } from '../../ui/Txt';

export function FinanceAvailabilityNotice() {
  return <Txt size={12} mut accessibilityLiveRegion="polite" style={{ paddingVertical: 12 }}>
    Platform-wide records for this area are unavailable.
  </Txt>;
}
