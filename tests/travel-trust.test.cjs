const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const localDbModule = path.resolve(__dirname, '../src/server/local-db.js');
const tripBoards = require(path.resolve(__dirname, '../src/server/trip-boards.js'));

test('shared boards enforce verified identity and reviews require a completed stay', () => {
  const originalDirectory = process.cwd();
  const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'astana-travel-test-'));
  fs.mkdirSync(path.join(tempDirectory, 'data'));
  process.chdir(tempDirectory);
  const db = require(localDbModule);

  try {
    const owner = db.createUser({
      id: randomUUID(),
      name: 'Owner',
      phone: '+77011111111',
      email: 'owner@example.com',
      emailVerified: true
    });
    const member = db.createUser({
      id: randomUUID(),
      name: 'Member',
      phone: '+77012222222',
      email: 'member@example.com',
      emailVerified: true
    });
    const outsider = db.createUser({
      id: randomUUID(),
      name: 'Outsider',
      phone: '+77013333333',
      email: 'outsider@example.com',
      emailVerified: true
    });
    const admin = db.createUser({
      id: randomUUID(),
      name: 'Admin',
      phone: '+77014444444',
      email: 'admin@example.com',
      emailVerified: true,
      role: 'admin'
    });

    const boardId = randomUUID();
    let board = db.createTripBoard({
      id: boardId,
      memberId: randomUUID(),
      owner,
      title: 'Family holiday',
      budget: 1200000
    });
    assert.equal(board.isOwner, true);
    assert.equal(db.getTripBoard(boardId, outsider.id), null);

    board = db.updateTripBoard({
      id: boardId,
      viewer: owner,
      action: 'invite_member',
      input: { email: member.email, memberId: randomUUID() }
    });
    assert.equal(board.members.length, 2);
    assert.equal(db.listTripBoards(member).length, 1);
    assert.equal(tripBoards.updateTripBoardSchema.safeParse({
      action: 'invite_member',
      phone: member.phone,
      email: member.email
    }).success, false);

    const hotel = {
      id: 'hotel-a',
      name: 'Hotel A',
      country: 'Turkey',
      city: 'Antalya',
      stars: 5,
      rating: 4.7,
      price: 500000,
      meal: 'All inclusive',
      beach: 'Private beach',
      image: ''
    };
    const participantLimitBoard = db.createTripBoard({
      id: randomUUID(),
      memberId: randomUUID(),
      owner,
      title: 'Participant limit',
      budget: 0
    });
    for (let index = 0; index < 19; index += 1) {
      db.updateTripBoard({
        id: participantLimitBoard.id,
        viewer: owner,
        action: 'invite_member',
        input: { email: `guest${index}@example.com`, memberId: randomUUID() }
      });
    }
    assert.throws(() => db.updateTripBoard({
      id: participantLimitBoard.id,
      viewer: owner,
      action: 'invite_member',
      input: { email: 'guest19@example.com', memberId: randomUUID() }
    }), error => error.statusCode === 409);

    const hotelLimitBoard = db.createTripBoard({
      id: randomUUID(),
      memberId: randomUUID(),
      owner,
      title: 'Hotel limit',
      budget: 0
    });
    for (let index = 0; index < 12; index += 1) {
      db.updateTripBoard({
        id: hotelLimitBoard.id,
        viewer: owner,
        action: 'add_hotel',
        input: {
          id: randomUUID(),
          hotel: { ...hotel, id: `hotel-${index}`, name: `Hotel ${index}` }
        }
      });
    }
    assert.throws(() => db.updateTripBoard({
      id: hotelLimitBoard.id,
      viewer: owner,
      action: 'add_hotel',
      input: { id: randomUUID(), hotel: { ...hotel, id: 'hotel-12', name: 'Hotel 12' } }
    }), error => error.statusCode === 409);

    board = db.updateTripBoard({
      id: boardId,
      viewer: owner,
      action: 'add_hotel',
      input: { id: randomUUID(), hotel }
    });
    board = db.updateTripBoard({
      id: boardId,
      viewer: member,
      action: 'vote',
      input: { id: randomUUID(), hotelId: hotel.id, vote: 'like', comment: 'Good fit' }
    });
    assert.equal(board.hotels[0].votes[0].vote, 'like');
    assert.throws(() => db.updateTripBoard({
      id: boardId,
      viewer: outsider,
      action: 'vote',
      input: { id: randomUUID(), hotelId: hotel.id, vote: 'pass', comment: '' }
    }));

    board = db.updateTripBoard({
      id: boardId,
      viewer: owner,
      action: 'decide',
      input: { hotelId: hotel.id }
    });
    assert.equal(board.chosenHotelId, hotel.id);
    assert.throws(() => db.updateTripBoard({
      id: boardId,
      viewer: member,
      action: 'vote',
      input: { id: randomUUID(), hotelId: hotel.id, vote: 'pass', comment: '' }
    }));

    const bookingId = randomUUID();
    db.createBooking({ id: bookingId, owner, hotel, trip: {}, price: hotel.price });
    assert.equal(db.findCompletedStay(owner.id, hotel.id), '');
    db.updateBookingStatus(bookingId, 'completed_demo');
    assert.equal(db.findCompletedStay(owner.id, hotel.id), bookingId);

    const review = db.createHotelReview({
      id: randomUUID(),
      hotelId: hotel.id,
      userId: owner.id,
      verifiedBookingId: bookingId,
      author: owner.name,
      rating: 5,
      text: 'Great stay'
    });
    assert.equal(review.verifiedStay, true);
    assert.equal(db.listHotelReviews(member).length, 0);
    assert.equal(db.listHotelReviews(admin).length, 1);

    const moderated = db.updateHotelReview({
      id: review.id,
      hotelId: hotel.id,
      action: 'moderate',
      status: 'published',
      userId: admin.id
    });
    assert.equal(moderated.rating, 5);
    assert.equal(db.listHotelReviews(member).length, 1);

    const liked = db.updateHotelReview({
      id: review.id,
      hotelId: hotel.id,
      action: 'like',
      userId: member.id
    });
    assert.equal(liked.review.likes, 1);
    assert.throws(() => db.updateHotelReview({
      id: review.id,
      hotelId: hotel.id,
      action: 'like',
      userId: member.id
    }));
    assert.equal(db.deleteHotelReview(review.id, 'wrong-hotel'), null);
    assert.equal(db.deleteHotelReview(review.id, hotel.id).rating, 0);
  } finally {
    db.db.close();
    process.chdir(originalDirectory);
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }
});
