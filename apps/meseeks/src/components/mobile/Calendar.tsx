import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@reactor/ui/accordion';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@reactor/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@reactor/ui/table';
import { cn } from '@reactor/ui/lib/utils';
import './Calendar.css';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const accents = {
	Event: 'border-primary',
	Birthday: 'border-muted-foreground',
	Holiday: 'border-destructive',
	Market: 'border-ring',
};

type Appointment = {
	date: string;
	type: keyof typeof accents;
	title: string;
	time?: string;
	detail: string;
};

function Appointments({ events }: { events: Appointment[] }) {
	if (!events.length) return null;
	return (
		<Accordion type="multiple" className="min-w-0 space-y-2">
			{events.map((event, index) => (
				<AccordionItem
					key={index}
					value={String(index)}
					className={cn('border-b-0 border-l-2 pl-2', accents[event.type])}
				>
					<AccordionTrigger className="min-w-0 gap-1 py-0 font-normal">
						<span className="min-w-0">
							{event.time && <span className="block font-medium tabular-nums">{event.time}</span>}
							{event.title}
							<span className="sr-only"> · {event.type}</span>
						</span>
					</AccordionTrigger>
					<AccordionContent className="pb-0 pt-1 text-muted-foreground">{event.detail}</AccordionContent>
				</AccordionItem>
			))}
		</Accordion>
	);
}

// The Chief's five-week agenda uses civil dates in the displayed time zone.
// UTC arithmetic keeps the grid stable across DST changes and browser time zones.
export function Calendar({ today, zone, events }: { today: string; zone: string; events: Appointment[] }) {
	const start = new Date(today + 'T00:00:00Z');
	start.setUTCDate(start.getUTCDate() - start.getUTCDay());
	const days = Array.from({ length: 35 }, (_, i) => {
		const day = new Date(start);
		day.setUTCDate(start.getUTCDate() + i);
		const date = day.toISOString().slice(0, 10);
		return { date, label: dayLabel.format(day), events: events.filter((event) => event.date === date) };
	});
	const range = days[0].label + ' – ' + days[34].label;
	const count = events.filter((event) => event.date === today).length;
	return (
		<Card data-kind="calendar">
			<CardHeader className="p-4 pb-2">
				<CardTitle>{range}</CardTitle>
				<CardDescription>
					{zone} · {count === 0 ? 'No events today' : count === 1 ? '1 event today' : count + ' events today'}
				</CardDescription>
			</CardHeader>
			<CardContent className="p-2 pt-0">
				<div className="agenda-shell">
					<Table aria-label={'Calendar · ' + range} className="table-fixed">
						<TableHeader>
							<TableRow className="hover:bg-transparent">
								{weekdays.map((day) => (
									<TableHead scope="col" key={day}>
										{day}
									</TableHead>
								))}
							</TableRow>
						</TableHeader>
						<TableBody>
							{[0, 7, 14, 21, 28].map((first) => (
								<TableRow key={first} className="hover:bg-transparent">
									{days.slice(first, first + 7).map(({ date, label, events }, col) => (
										<TableCell
											key={date}
											data-date={date}
											data-empty={!events.length}
											aria-current={date === today ? 'date' : undefined}
											className="align-top aria-[current=date]:bg-accent/50"
										>
											<div className="mb-1 font-medium">
												<span className="weekday text-xs text-muted-foreground">
													{weekdays[col]}
												</span>
												<time dateTime={date}>{label}</time>
												{date === today && <span className="block text-xs">Today</span>}
											</div>
											<Appointments events={events} />
										</TableCell>
									))}
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			</CardContent>
		</Card>
	);
}

export function sampleDay({ title, start, place, schedule }: Record<string, string>) {
	const events: Appointment[] = [
		{ date: '2027-04-06', type: 'Event', title, time: start, detail: place },
		{
			date: '2027-04-06',
			type: 'Event',
			title: 'Catalog review',
			time: '14:00',
			detail: 'Studio · Check the cover and captions.',
		},
		{
			date: '2027-04-06',
			type: 'Event',
			title: 'Photo shoot',
			time: '16:00',
			detail: 'Studio · Bring both paper samples.',
		},
	];
	return events.slice(0, schedule === 'Free day' ? 0 : schedule === 'One event' ? 1 : events.length);
}

export function SampleCalendar(data: Record<string, string>) {
	const events: Appointment[] = [
		...sampleDay(data),
		{
			date: '2027-04-08',
			type: 'Event',
			title: 'Color proof',
			time: '10:00–11:00',
			detail: 'Print shop · Compare the proofs in daylight.',
		},
		{
			date: '2027-04-12',
			type: 'Event',
			title: 'Print run',
			time: '09:30',
			detail: 'Print shop · Review the first ten copies.',
		},
		{ date: '2027-04-17', type: 'Birthday', title: 'Studio anniversary', detail: 'The studio turns five.' },
		{
			date: '2027-04-21',
			type: 'Event',
			title: 'Bookbinding',
			time: '15:00',
			detail: 'Workshop · Review the bound sample.',
		},
		{ date: '2027-04-25', type: 'Market', title: 'Book fair', detail: 'North hall · Table 12.' },
		{ date: '2027-05-01', type: 'Holiday', title: 'Labour Day', detail: 'The print shop is closed.' },
		{
			date: '2027-05-05',
			type: 'Event',
			title: 'Catalog launch',
			time: '18:00',
			detail: 'Studio · Doors open at 17:30.',
		},
	];
	return <Calendar today="2027-04-06" zone={data.zone} events={events} />;
}
