import type {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
	INodePropertyOptions,
	PostReceiveAction,
} from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { Fluentbooking } from '../nodes/Fluentbooking/Fluentbooking.node';
import {
	bookingWindowToBody,
	checkCalendarProfile,
	checkCalendarType,
	dateOverridesToBody,
	durationChoicesToBody,
	hostSchedulesToBody,
} from '../nodes/Fluentbooking/shared/fluentbooking';
import { context } from './helpers';

/**
 * Field audit, 2026-12-19: request fields FluentBooking 2.6.0 (free and Pro)
 * reads that the node didn't expose. Each is added to version 2 only.
 */
const properties = new Fluentbooking().description.properties;

const shownFor = (
	property: INodeProperties,
	resource: string,
	operation: string,
	version: number,
) => {
	const show = property.displayOptions?.show;
	return (
		!!show?.resource?.includes(resource) &&
		!!show?.operation?.includes(operation) &&
		(!show['@version'] || (show['@version'] as number[]).includes(version))
	);
};

/** Every option of the version 2 collections an operation shows, by name. */
const collectionOptions = (resource: string, operation: string) =>
	properties
		.filter(
			(property) => property.type === 'collection' && shownFor(property, resource, operation, 2),
		)
		.flatMap((collection) =>
			(collection.options as INodeProperties[]).filter((option) => {
				const ops = option.displayOptions?.show?.['/operation'] as string[] | undefined;
				return !ops || ops.includes(operation);
			}),
		);

const option = (resource: string, operation: string, name: string) =>
	collectionOptions(resource, operation).find((o) => o.name === name);

const operation = (resource: string, value: string) =>
	properties
		.filter(
			(property) =>
				property.name === 'operation' &&
				property.displayOptions?.show?.resource?.includes(resource),
		)
		.flatMap((property) => property.options as INodePropertyOptions[])
		.find((o) => o.value === value);

const body = (options: IHttpRequestOptions) => options.body as IDataObject;
const request = (): IHttpRequestOptions => ({ method: 'POST', url: '/x', body: {} });

function run(preSend: typeof hostSchedulesToBody, parameters: IDataObject) {
	const { ctx } = context(parameters);
	return preSend.call(ctx, request());
}

// [resource, operation, field, request key]
const ADDED: Array<[string, string, string, string]> = [
	['eventType', 'create', 'color', 'color_schema'],
	['eventType', 'update', 'color', 'color_schema'],
	['eventType', 'update', 'maxBookPerSlot', 'max_book_per_slot'],
	['eventType', 'update', 'isDisplaySpots', 'is_display_spots'],
	['eventType', 'create', 'bufferBefore', 'settings.buffer_time_before'],
	['eventType', 'create', 'bufferAfter', 'settings.buffer_time_after'],
	['eventType', 'create', 'slotInterval', 'settings.slot_interval'],
	['eventType', 'create', 'minimumNotice', 'settings.schedule_conditions.value'],
	['eventType', 'create', 'minimumNoticeUnit', 'settings.schedule_conditions.unit'],
	['eventType', 'setAvailability', 'commonSchedule', 'common_schedule'],
	['eventType', 'getBookingPage', 'duration', 'duration'],
	['eventType', 'getBookingPage', 'hostId', 'host_id'],
	['eventType', 'get', 'include', 'with'],
	['booking', 'create', 'asAdmin', 'source'],
	['booking', 'create', 'customFields', 'custom_fields'],
	['booking', 'create', 'duration', 'duration'],
	['booking', 'create', 'hostUserId', 'host_user_id'],
	['booking', 'create', 'recurringCount', 'recurring_count'],
	['booking', 'create', 'status', 'status'],
	['booking', 'changeStatus', 'refundPayment', 'refund_payment'],
	['booking', 'changeStatus', 'updateAll', 'update_all'],
	['booking', 'getAll', 'eventKind', 'filters[event_type]'],
	['booking', 'export', 'eventKind', 'filters[event_type]'],
	['booking', 'getRescheduleTimes', 'duration', 'duration'],
	['booking', 'getRescheduleTimes', 'hostId', 'host_id'],
	['calendar', 'getAll', 'calendarType', 'query[calendarType]'],
	['calendar', 'getAll', 'include', 'with'],
	['calendar', 'get', 'include', 'with'],
	['calendar', 'create', 'installAddons', 'features'],
	['calendar', 'create', 'calendarTitle', 'calendar.title'],
	['calendar', 'create', 'calendarType', 'calendar.type'],
	['calendar', 'create', 'color', 'calendar.slot.color_schema'],
	['calendar', 'create', 'firstEventKind', 'calendar.slot.event_type'],
	['calendar', 'create', 'locationHeading', 'calendar.slot.location_heading'],
	['calendar', 'create', 'teamMembers', 'calendar.slot.settings.team_members'],
	['calendar', 'updateSharingSettings', 'title', 'calendar_data.title'],
	['calendar', 'updateSharingSettings', 'timezone', 'calendar_data.timezone'],
	['calendar', 'updateSharingSettings', 'description', 'calendar_data.description'],
	['calendar', 'updateSharingSettings', 'calendarAvatar', 'calendar_data.calendar_avatar'],
	['calendar', 'updateSharingSettings', 'featuredImage', 'calendar_data.featured_image'],
	['calendar', 'updateSharingSettings', 'phone', 'calendar_data.phone'],
	['host', 'searchUsers', 'selectedId', 'selected_id'],
	['coupon', 'get', 'include', 'with'],
	['coupon', 'getAll', 'include', 'with'],
];

describe('fields added by the audit', () => {
	it.each(ADDED)('%s > %s: %s sends %s', (resource, op, name, key) => {
		const found = option(resource, op, name);
		expect(found, `${name} is in a version 2 collection`).toBeDefined();
		expect(found?.routing?.send?.property).toBe(key);
	});

	it.each([
		[
			'eventType',
			'create',
			['bookingWindow', 'bookingWindowDays', 'bookingWindowStart', 'bookingWindowEnd'],
		],
		['eventType', 'update', ['durationChoices']],
		['eventType', 'setAvailability', ['bookingWindow', 'dateOverrides', 'hostSchedules']],
		['availabilitySchedule', 'update', ['dateOverrides']],
	])('%s > %s has %j (built by a preSend)', (resource, op, names) => {
		for (const name of names as string[]) expect(option(resource, op, name)).toBeDefined();
	});

	it('update-only fields stay off Create, create-only fields off Update', () => {
		expect(option('eventType', 'create', 'durationChoices')).toBeUndefined();
		expect(option('eventType', 'create', 'maxBookPerSlot')).toBeUndefined();
		expect(option('eventType', 'update', 'bufferBefore')).toBeUndefined();
		expect(option('eventType', 'getAvailableTimes', 'duration')).toBeUndefined();
	});

	it('version 1 shows none of them', () => {
		const v1 = properties.filter((property) =>
			shownFor(property, 'eventType', 'setAvailability', 1),
		);
		expect(v1.some((property) => property.name === 'options')).toBe(false);
	});
});

describe('booking window', () => {
	it('sends nothing when not set', async () => {
		const options = await run(bookingWindowToBody('options', ''), { options: {} });
		expect(body(options)).toEqual({});
	});

	it('days ahead, under settings on Create', async () => {
		const options = await run(bookingWindowToBody('additionalFields', 'settings'), {
			additionalFields: { bookingWindow: 'range_days', bookingWindowDays: 30 },
		});
		expect(body(options)).toEqual({ settings: { range_type: 'range_days', range_days: 30 } });
	});

	it('a date range at the body root on Set Availability', async () => {
		const options = await run(bookingWindowToBody('options', ''), {
			options: {
				bookingWindow: 'range_date_between',
				bookingWindowStart: '2027-01-01',
				bookingWindowEnd: '2027-03-31',
			},
		});
		expect(body(options)).toEqual({
			range_type: 'range_date_between',
			range_date_between: ['2027-01-01', '2027-03-31'],
		});
	});

	it('refuses a date range without both dates', async () => {
		await expect(
			run(bookingWindowToBody('options', ''), {
				options: { bookingWindow: 'range_date_between', bookingWindowStart: '2027-01-01' },
			}),
		).rejects.toThrow(/Window Start/);
	});

	it('indefinitely', async () => {
		const options = await run(bookingWindowToBody('options', ''), {
			options: { bookingWindow: 'range_indefinite' },
		});
		expect(body(options)).toEqual({ range_type: 'range_indefinite' });
	});
});

describe('date overrides', () => {
	it('groups rows by date', async () => {
		const options = await run(dateOverridesToBody('options', 'date_overrides'), {
			options: {
				dateOverrides: {
					override: [
						{ date: '2026-12-24', startTime: '9:00', endTime: '12:00' },
						{ date: '2026-12-24', startTime: '13:00', endTime: '15:00' },
						{ date: '2026-12-31', startTime: '10:00', endTime: '11:00' },
					],
				},
			},
		});
		expect(body(options)).toEqual({
			date_overrides: {
				'2026-12-24': [
					{ start: '09:00', end: '12:00' },
					{ start: '13:00', end: '15:00' },
				],
				'2026-12-31': [{ start: '10:00', end: '11:00' }],
			},
		});
	});

	it('refuses a bad date or time', async () => {
		await expect(
			run(dateOverridesToBody('options', 'date_overrides'), {
				options: {
					dateOverrides: { override: [{ date: '24/12', startTime: '9:00', endTime: '12:00' }] },
				},
			}),
		).rejects.toThrow(/YYYY-MM-DD/);
	});

	it('sends nothing without rows', async () => {
		const options = await run(dateOverridesToBody('options', 'date_overrides'), { options: {} });
		expect(body(options)).toEqual({});
	});
});

describe('duration choices and host schedules', () => {
	it('turns duration choices into multi_duration, with Duration as the default', async () => {
		const options = await run(durationChoicesToBody, {
			eventDuration: 30,
			additionalFields: { durationChoices: '15, 30, 60' },
		});
		expect(body(options)).toEqual({
			multi_duration: {
				enabled: true,
				default_duration: '30',
				available_durations: ['15', '30', '60'],
			},
		});
	});

	it('falls back to the first choice when Duration is not one of them', async () => {
		const options = await run(durationChoicesToBody, {
			eventDuration: 45,
			additionalFields: { durationChoices: '15,30' },
		});
		expect(body(options).multi_duration).toMatchObject({ default_duration: '15' });
	});

	it('sends no multi_duration without choices', async () => {
		const options = await run(durationChoicesToBody, { eventDuration: 30, additionalFields: {} });
		expect(body(options)).toEqual({});
	});

	it('maps host schedules by host ID', async () => {
		const options = await run(hostSchedulesToBody, {
			options: {
				hostSchedules: {
					schedule: [
						{ hostId: 1, scheduleId: 3 },
						{ hostId: 13, scheduleId: 0 },
					],
				},
			},
		});
		expect(body(options)).toEqual({ hosts_schedules: { '1': 3 } });
	});
});

describe("event type 'Include' extras", () => {
	it('keeps the extras next to the event type', async () => {
		const get = operation('eventType', 'get');
		const steps = get?.routing?.output?.postReceive as PostReceiveAction[];
		const { ctx } = context({ output: 'simplified' });
		let items = [
			{
				json: {
					calendar_event: { id: 4, title: 'Call', slug: 'call' },
					smart_codes: { texts: [] },
				} as IDataObject,
			},
		];
		// The first step checks the HTTP response, which this test has none of.
		for (const step of steps.slice(1)) {
			items = await (
				step as (this: IExecuteSingleFunctions, i: typeof items) => Promise<typeof items>
			).call(ctx, items);
		}
		expect(items[0].json).toMatchObject({ id: 4, title: 'Call', smart_codes: { texts: [] } });
		expect(items[0].json.slug).toBeUndefined();
	});
});

describe("booking 'Only My Bookings'", () => {
	const preSend = (op: string) =>
		operation('booking', op)?.routing?.send?.preSend?.at(-1) as typeof hostSchedulesToBody;
	const get = (filters: IDataObject, typeVersion = 2) => {
		const { ctx } = context({ filters });
		const versioned = {
			...ctx,
			getNode: () => ({ ...ctx.getNode(), typeVersion }),
		} as IExecuteSingleFunctions;
		return preSend('getAll').call(versioned, { method: 'GET', url: '/schedules', qs: {} });
	};

	it('sends filters[author]=me', async () => {
		expect((await get({ onlyMine: true })).qs).toEqual({ 'filters[author]': 'me' });
	});

	it('leaves a chosen calendar alone', async () => {
		expect((await get({ onlyMine: true, calendarId: 2 })).qs).toEqual({});
	});

	it('does nothing in version 1 or when off', async () => {
		expect((await get({ onlyMine: true }, 1)).qs).toEqual({});
		expect((await get({})).qs).toEqual({});
	});

	it('Export has it too', () => {
		expect(preSend('export')).toBe(preSend('getAll'));
		expect(option('booking', 'export', 'onlyMine')).toBeDefined();
	});
});

describe('calendar checks', () => {
	const post = (b: IDataObject): IHttpRequestOptions => ({ method: 'POST', url: '/x', body: b });
	const call = (preSend: typeof checkCalendarType, b: IDataObject) => {
		const { ctx } = context({});
		return preSend.call(ctx, post(b));
	};

	it('a host calendar needs nothing more', async () => {
		await expect(call(checkCalendarType, { calendar: { type: 'simple' } })).resolves.toBeDefined();
	});

	it('a team calendar needs a title and team members', async () => {
		await expect(call(checkCalendarType, { calendar: { type: 'team' } })).rejects.toThrow(
			/Calendar Title/,
		);
		await expect(
			call(checkCalendarType, {
				calendar: { type: 'team', title: 'Sales', slot: { settings: { team_members: [1] } } },
			}),
		).resolves.toBeDefined();
	});

	it('a calendar profile needs a title', async () => {
		await expect(call(checkCalendarProfile, {})).resolves.toBeDefined();
		await expect(
			call(checkCalendarProfile, { calendar_data: { phone: '+15555550123' } }),
		).rejects.toThrow(/Title/);
		await expect(
			call(checkCalendarProfile, { calendar_data: { title: 'Jane' } }),
		).resolves.toBeDefined();
	});

	it('Create sends the fixed values only as defaults', async () => {
		const create = operation('calendar', 'create');
		const first = create?.routing?.send?.preSend?.[1] as typeof checkCalendarType;
		const { ctx } = context({});
		const options = await first.call(
			ctx,
			post({ calendar: { type: 'team', slot: { event_type: 'round_robin' } } }),
		);
		expect(body(options).calendar).toMatchObject({
			type: 'team',
			slot: { event_type: 'round_robin', schedule_type: 'weekly_schedules' },
		});
	});
});

describe("'Include' on lists", () => {
	it('copies the extras onto each item', async () => {
		const getAll = operation('coupon', 'getAll');
		const steps = getAll?.routing?.output?.postReceive as PostReceiveAction[];
		const { ctx } = context({});
		let items = [
			{
				json: { coupons: [{ id: 1 }, { id: 2 }], event_lists: [{ label: 'Jane' }] } as IDataObject,
			},
		];
		for (const step of steps.slice(1)) {
			items = await (
				step as (this: IExecuteSingleFunctions, i: typeof items) => Promise<typeof items>
			).call(ctx, items);
		}
		expect(items).toHaveLength(2);
		expect(items[1].json).toEqual({ id: 2, event_lists: [{ label: 'Jane' }] });
	});
});
