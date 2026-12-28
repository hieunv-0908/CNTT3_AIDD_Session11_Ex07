import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {startTestServer} from './support/app-server.js';

let app;
before(async () => { app = await startTestServer(); });
after(async () => { await app.stop(); });

const ROOM_CONFLICT_ERROR = 'Phòng đã có người đặt trong giờ này';

test('TC1a: khác người đặt cùng khung giờ ở hai phòng khác nhau vẫn thành công', async () => {
  const first = await app.book({roomId: 1, owner: 'Nam', date: '2099-07-01', startTime: '09:00', endTime: '10:00'});
  const second = await app.book({roomId: 2, owner: 'Hà', date: '2099-07-01', startTime: '09:00', endTime: '10:00'});
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
});

test('TC1b: cùng người đặt hai phòng khác nhau nhưng không chồng giờ vẫn thành công', async () => {
  const first = await app.book({roomId: 1, owner: 'Nam', date: '2099-07-02', startTime: '09:00', endTime: '10:00'});
  const second = await app.book({roomId: 2, owner: 'Nam', date: '2099-07-02', startTime: '11:00', endTime: '12:00'});
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
});

test('TC2: cùng người đặt hai phòng khác nhau trùng hệt giờ bị từ chối với lỗi riêng', async () => {
  assert.equal(
    (await app.book({roomId: 1, owner: 'Nam', date: '2099-07-03', startTime: '09:00', endTime: '10:00', title: 'Họp Sen'})).status,
    201,
  );
  const blocked = await app.book({
    roomId: 2,
    owner: 'Nam',
    date: '2099-07-03',
    startTime: '09:00',
    endTime: '10:00',
    title: 'Họp Trúc trùng hệt',
  });
  assert.equal(blocked.status, 409);
  assert.notEqual(blocked.body.error, ROOM_CONFLICT_ERROR);
  assert.match(blocked.body.error, /bạn|lịch khác/i);

  const saved = (await app.listBookings()).filter((item) => item.title === 'Họp Trúc trùng hệt');
  assert.equal(saved.length, 0);
});

test('TC2: cùng người đặt hai phòng khác nhau chồng giờ một phần, bao trọn hoặc nằm gọn đều bị từ chối', async () => {
  assert.equal(
    (await app.book({roomId: 1, owner: 'Nam', date: '2099-07-04', startTime: '09:00', endTime: '10:00', title: 'Lịch gốc'})).status,
    201,
  );

  const overlappingSlots = [
    ['09:30', '10:30', 'chồng sau'],
    ['08:30', '09:30', 'chồng trước'],
    ['08:00', '11:00', 'bao trọn'],
    ['09:15', '09:45', 'nằm gọn'],
  ];

  for (const [startTime, endTime, label] of overlappingSlots) {
    const res = await app.book({
      roomId: 2,
      owner: 'Nam',
      date: '2099-07-04',
      startTime,
      endTime,
      title: `Trùng ${label}`,
    });
    assert.equal(res.status, 409, `Phải từ chối trường hợp ${label} (${startTime}–${endTime})`);
    assert.notEqual(res.body.error, ROOM_CONFLICT_ERROR, `Lỗi trường hợp ${label} phải khác lỗi trùng phòng`);
    assert.match(res.body.error, /bạn|lịch khác/i, `Lỗi trường hợp ${label} phải nói rõ lý do lịch cá nhân`);
  }
});

test('TC3: lịch liền kề cùng người ở phòng khác được chấp nhận', async () => {
  assert.equal(
    (await app.book({roomId: 1, owner: 'Nam', date: '2099-07-05', startTime: '09:00', endTime: '10:00'})).status,
    201,
  );
  const afterSlot = await app.book({roomId: 2, owner: 'Nam', date: '2099-07-05', startTime: '10:00', endTime: '11:00'});
  const beforeSlot = await app.book({roomId: 3, owner: 'Nam', date: '2099-07-05', startTime: '08:00', endTime: '09:00'});
  assert.equal(afterSlot.status, 201);
  assert.equal(beforeSlot.status, 201);
});

test('TC4: lịch đã hủy ở phòng này không chặn đặt cùng khung giờ ở phòng khác', async () => {
  assert.equal(
    (await app.book({roomId: 1, owner: 'Nam', date: '2099-07-06', startTime: '09:00', endTime: '10:00', title: 'Sẽ hủy để đặt phòng khác'})).status,
    201,
  );
  const target = (await app.listBookings()).find((item) => item.title === 'Sẽ hủy để đặt phòng khác');
  assert.equal((await app.api(`/api/bookings/${target.id}/cancel`, 'PATCH', {scope: 'single'})).status, 200);

  const rebook = await app.book({roomId: 2, owner: 'Nam', date: '2099-07-06', startTime: '09:00', endTime: '10:00', title: 'Đặt lại phòng Trúc'});
  assert.equal(rebook.status, 201);
});

test('TC5a: đặt lặp vướng 1 tuần do lịch cá nhân ở phòng khác thì báo ngày trùng và cho bỏ qua tuần vướng', async () => {
  assert.equal(
    (await app.book({roomId: 2, owner: 'Nam', date: '2099-08-08', startTime: '09:00', endTime: '10:00', title: 'Chặn cá nhân'})).status,
    201,
  );

  const blocked = await app.book({
    roomId: 1,
    owner: 'Nam',
    date: '2099-08-01',
    startTime: '09:00',
    endTime: '10:00',
    title: 'Chuỗi lặp vướng cá nhân',
    repeatWeekly: true,
    weeks: 3,
    skipConflicts: false,
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.partialConflict, true);
  assert.deepEqual(blocked.body.conflictDates, ['2099-08-08']);
  assert.deepEqual(blocked.body.availableDates, ['2099-08-01', '2099-08-15']);
  assert.match(blocked.body.error, /bạn|lịch khác/i);
  assert.equal((await app.listBookings()).filter((item) => item.title === 'Chuỗi lặp vướng cá nhân').length, 0);

  const skipped = await app.book({
    roomId: 1,
    owner: 'Nam',
    date: '2099-08-01',
    startTime: '09:00',
    endTime: '10:00',
    title: 'Chuỗi lặp vướng cá nhân',
    repeatWeekly: true,
    weeks: 3,
    skipConflicts: true,
  });
  assert.equal(skipped.status, 201);
  assert.deepEqual(skipped.body.dates, ['2099-08-01', '2099-08-15']);
  assert.equal((await app.listBookings()).filter((item) => item.title === 'Chuỗi lặp vướng cá nhân').length, 2);
});

test('TC5b: đặt lặp vướng tất cả các tuần do lịch cá nhân ở phòng khác thì từ chối toàn bộ', async () => {
  assert.equal(
    (await app.book({roomId: 2, owner: 'Nam', date: '2099-09-01', startTime: '14:00', endTime: '15:00', title: 'Chặn hết 1'})).status,
    201,
  );
  assert.equal(
    (await app.book({roomId: 3, owner: 'Nam', date: '2099-09-08', startTime: '14:00', endTime: '15:00', title: 'Chặn hết 2'})).status,
    201,
  );

  const blocked = await app.book({
    roomId: 1,
    owner: 'Nam',
    date: '2099-09-01',
    startTime: '14:00',
    endTime: '15:00',
    title: 'Chuỗi bị chặn hết',
    repeatWeekly: true,
    weeks: 2,
    skipConflicts: false,
  });
  assert.equal(blocked.status, 409);
  assert.notEqual(blocked.body.partialConflict, true);
  assert.match(blocked.body.error, /bạn|lịch khác/i);
  assert.equal((await app.listBookings()).filter((item) => item.title === 'Chuỗi bị chặn hết').length, 0);
});

test('TC5c: đặt lặp vướng 1 tuần do chồng giờ lệch giờ bắt đầu với lịch cá nhân ở phòng khác vẫn bị bắt', async () => {
  assert.equal(
    (await app.book({roomId: 2, owner: 'Nam', date: '2099-10-08', startTime: '09:30', endTime: '10:30', title: 'Chặn lệch giờ'})).status,
    201,
  );

  const blocked = await app.book({
    roomId: 1,
    owner: 'Nam',
    date: '2099-10-01',
    startTime: '09:00',
    endTime: '10:00',
    title: 'Chuỗi lệch giờ',
    repeatWeekly: true,
    weeks: 3,
    skipConflicts: false,
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.partialConflict, true);
  assert.deepEqual(blocked.body.conflictDates, ['2099-10-08']);
  assert.deepEqual(blocked.body.availableDates, ['2099-10-01', '2099-10-15']);
  assert.match(blocked.body.error, /bạn|lịch khác/i);
});
