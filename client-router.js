var App = {
  memberId: null,
  memberName: null,
  isAdmin: false,     // true の間は自分の名前を持たず、全チーム・全参加登録を自由に編集できる
  members: [],
  tournamentId: null,
  tab: 'participation',
  detail: null,       // 現在表示中の大会詳細（getTournamentDetail のレスポンス）
  formTournamentId: null // null=新規作成, それ以外=編集対象のID
};

var SCREENS = ['view-home', 'view-list', 'view-detail', 'view-tournament-form'];

function showScreen(id) {
  SCREENS.forEach(function (s) {
    document.getElementById(s).classList.toggle('hidden', s !== id);
  });

  // ホーム画面では選択欄そのものが見えているのでバッジは不要。それ以外では常に表示する。
  var badge = document.getElementById('member-badge');
  badge.classList.toggle('hidden', id === 'view-home' || !App.memberName);
}

function goHome() {
  showScreen('view-home');
}

function goToList() {
  showScreen('view-list');
  refreshTournamentList();
}

function goToDetail(tournamentId) {
  App.tournamentId = tournamentId;
  App.tab = 'participation';
  showScreen('view-detail');
  setActiveTab('participation');
  updateDetailNameBar_();
  refreshTournamentDetail();
}

/**
 * 名前がまだ選ばれていない（＝共有リンクから直接この画面に来た）ときだけ、
 * 詳細画面の一番上に名前選択バーを出す。
 */
function updateDetailNameBar_() {
  var bar = document.getElementById('detail-name-select-bar');
  bar.classList.toggle('hidden', !!App.memberId || App.isAdmin);
}

function setActiveTab(tab) {
  App.tab = tab;
  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  ['participation', 'teams', 'info'].forEach(function (t) {
    document.getElementById('tab-' + t).classList.toggle('hidden', t !== tab);
  });
}

function goToTournamentForm(tournamentId) {
  App.formTournamentId = tournamentId || null;
  showScreen('view-tournament-form');
  fillTournamentForm(tournamentId);
}

document.addEventListener('DOMContentLoaded', function () {
  document.getElementById('go-list-btn').addEventListener('click', onSelectMemberAndGoList);
  document.getElementById('add-member-btn').addEventListener('click', onAddMember);
  document.getElementById('admin-enter-btn').addEventListener('click', onEnterAsAdmin);
  document.getElementById('list-back-btn').addEventListener('click', goHome);
  document.getElementById('list-new-btn').addEventListener('click', function () { goToTournamentForm(null); });
  document.getElementById('include-past-toggle').addEventListener('change', refreshTournamentList);

  document.getElementById('detail-back-btn').addEventListener('click', goToList);
  document.getElementById('detail-member-confirm-btn').addEventListener('click', onConfirmDetailMember);
  document.getElementById('detail-add-member-btn').addEventListener('click', onAddMemberForDetail);
  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { setActiveTab(btn.dataset.tab); });
  });

  document.getElementById('form-back-btn').addEventListener('click', function () {
    if (App.formTournamentId) goToDetail(App.formTournamentId); else goToList();
  });
  document.getElementById('form-submit-btn').addEventListener('click', onSubmitTournamentForm);
  document.getElementById('form-delete-btn').addEventListener('click', onDeleteTournament);

  initHome();

  // 大会ごとの共有リンク（?tournamentId=...）で開かれた場合は、
  // ホーム画面を経由せずその大会の詳細画面に直接ジャンプする
  // （名前は詳細画面の上部で選んでもらう）。
  if (INITIAL_TOURNAMENT_ID) {
    goToDetail(INITIAL_TOURNAMENT_ID);
  } else {
    goHome();
  }
});
