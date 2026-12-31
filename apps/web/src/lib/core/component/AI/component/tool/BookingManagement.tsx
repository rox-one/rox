import { t } from '@app/lib/i18n';
import Calendar from '@icon/system/regular/calendar.svg';
import { createSignal } from 'solid-js';
import { BaseTool } from './BaseTool';
import { Tool } from './Tool';
import { createToolRenderer } from './ToolRenderer';
import { bookingStatusLabel } from './tool-labels';

type BookingManagementTool =
  | 'ReadBookingSettings'
  | 'UpdateBookingSettings'
  | 'ListBookings'
  | 'GetBookingInsights'
  | 'GetBookingRescheduleSlots'
  | 'ChangeBooking';

function bookingManagementHandler(
  name: BookingManagementTool,
  label: () => string
) {
  return createToolRenderer({
    name,
    render: (ctx) => {
      const [expanded, setExpanded] = createSignal(false);
      const result = () => ctx.response?.data;
      const status = () => {
        const data = result();
        if (data === undefined) return undefined;
        if ('bookings' in data)
          return t('chatTools.bookings', { count: data.bookings.length });
        if ('slots' in data)
          return t('chatTools.times', { count: data.slots.length });
        if ('current' in data)
          return t('chatTools.events', { count: data.current.counts.total });
        if ('status' in data) return bookingStatusLabel(data.status);
        return name === 'UpdateBookingSettings'
          ? t('chatTools.saved')
          : t('chatTools.loaded');
      };
      return (
        <BaseTool
          icon={Calendar}
          type="call"
          renderContext={ctx.renderContext}
          response={
            expanded() && result() !== undefined ? (
              <pre class="max-h-96 overflow-auto whitespace-pre-wrap break-words p-3 text-xs">
                {JSON.stringify(result(), null, 2)}
              </pre>
            ) : undefined
          }
        >
          <span class="min-w-0 flex-1">{label()}</span>
          <Tool.ResultToggle
            expanded={expanded()}
            onToggle={() => setExpanded((value) => !value)}
            showToggle={result() !== undefined}
            status={status()}
          />
        </BaseTool>
      );
    },
  });
}

export const readBookingSettingsHandler = bookingManagementHandler(
  'ReadBookingSettings',
  () => t('chatTools.readBookingSettings')
);
export const updateBookingSettingsHandler = bookingManagementHandler(
  'UpdateBookingSettings',
  () => t('chatTools.updateBookingSettings')
);
export const listBookingsHandler = bookingManagementHandler(
  'ListBookings',
  () => t('chatTools.listBookings')
);
export const getBookingInsightsHandler = bookingManagementHandler(
  'GetBookingInsights',
  () => t('chatTools.bookingInsights')
);
export const getBookingRescheduleSlotsHandler = bookingManagementHandler(
  'GetBookingRescheduleSlots',
  () => t('chatTools.findReplacementTimes')
);
export const changeBookingHandler = bookingManagementHandler(
  'ChangeBooking',
  () => t('chatTools.changeBooking')
);
