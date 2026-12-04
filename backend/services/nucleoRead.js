// One live read through CrystalEye's tools program: a "quick request" that core
// asks Nucleo to run as the calling user (coreApi.nucleo.quick, core 0.1.246 or
// later; only the requests listed in module.manifest.json "nucleoQuick"). A read
// that fails throws, and the routes answer with an error, never with an empty
// result.
const APP = 'crystaleye';
const NO_NUCLEO = ['not_available', 'not_configured', 'unreachable']; // 503; any other failure 502

class ReadFailed extends Error {
  // detail: the tools' own error text, when there is one.
  constructor(reason, message, detail) {
    super(message);
    this.detail = detail;
    this.status = NO_NUCLEO.includes(reason) ? 503 : 502;
    this.reason = reason;
  }
}

const unexpected = () => new ReadFailed('unexpected_answer', 'RockMaker\'s answer was not understood');

// Runs one request for the user -> the object it printed.
async function quick(coreApi, request, args, user) {
  if (typeof coreApi.nucleo?.quick !== 'function') {
    throw new ReadFailed('not_available', 'Reading RockMaker needs core 0.1.246 or later');
  }
  const answer = await coreApi.nucleo.quick({ app: APP, request, args, requestedBy: user });
  if (!answer.ok) throw new ReadFailed(answer.reason, `RockMaker could not be read: ${answer.error}`, answer.error);
  return answer.result || {};
}

// The tools decide whose plates to give from the account a request runs as, so
// before plates are read "user.current" is asked, and nothing is read when it
// names anyone but the calling user (a shared lookup account would otherwise
// show one account's plates to everyone). -> { user, developer }
async function sameUser(coreApi, user) {
  const who = await quick(coreApi, 'user.current', {}, user);
  if (who.user !== user.username) {
    throw new ReadFailed('wrong_account',
      'RockMaker would be read under another account than yours, so no plate details are shown');
  }
  return who;
}

// The tools' refusals begin with a word: "invalid: ", "conflict: ", "not_allowed: ".
const REFUSALS = { invalid: 400, conflict: 409, not_allowed: 403 };

// Answers a request the tools refused, with their own text. -> false when the
// error is anything else (the caller throws it on).
function refused(res, err) {
  const word = err instanceof ReadFailed && err.status === 502 && /^(\w+): /.exec(err.detail || '');
  if (!word || !REFUSALS[word[1]]) return false;
  res.status(REFUSALS[word[1]]).json({ error: err.detail.slice(word[0].length), reason: word[1] });
  return true;
}

// Express handler wrapper: a failed read answers with its status and reason.
const handling = (failure, handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (err) {
    if (err instanceof ReadFailed) {
      console.warn(`crystaleye: ${failure} (${err.reason}): ${err.message}`);
      return res.status(err.status).json({ error: err.message, reason: err.reason });
    }
    console.error(`crystaleye: ${failure}:`, err);
    res.status(500).json({ error: failure });
  }
};

module.exports = { ReadFailed, unexpected, quick, sameUser, refused, handling };
