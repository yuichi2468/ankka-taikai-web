function escapeHtml_(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatDate_(value) {
  if (!value) return '';
  var d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
}

function formatDateTime_(value) {
  if (!value) return '';
  var d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return formatDate_(value) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/**
 * 複数日開催に対応：終了日が無い、または開始日と同じ日なら単日表示、
 * 異なる日付が入っていれば「開始日 〜 終了日」の範囲表示にする。
 */
function formatDateRange_(startValue, endValue) {
  if (!startValue) return '未定';
  var start = formatDate_(startValue);
  if (!endValue) return start;
  var end = formatDate_(endValue);
  return start === end ? start : start + ' 〜 ' + end;
}

// ---------- ホーム ----------

/**
 * 先頭に「選択してください」のプレースホルダーを必ず入れる。
 * これが無いとブラウザは先頭のメンバーを勝手に選択済み扱いにしてしまい、
 * 選び忘れたまま他人の名前で操作してしまう事故につながる。
 */
function memberOptionsHtml_() {
  return '<option value="">選択してください</option>' + App.members.map(function (m) {
    return '<option value="' + escapeHtml_(m.memberId) + '">' + escapeHtml_(m.name) + '</option>';
  }).join('');
}

function initHome() {
  callApi('listMembers').then(function (members) {
    App.members = members;
    // 常に「選択してください」を初期状態にする（前回選んだ人を勝手に復元しない）。
    var optionsHtml = memberOptionsHtml_();
    document.getElementById('member-select').innerHTML = optionsHtml;
    // 共有リンクで直接開いたときに詳細画面の上部で使う名前選択にも同じ選択肢を入れておく。
    document.getElementById('detail-member-select').innerHTML = optionsHtml;
  }).catch(function (err) { showToast(err.message); });
}

function onSelectMemberAndGoList() {
  var select = document.getElementById('member-select');
  var memberId = select.value;
  var member = App.members.filter(function (m) { return m.memberId === memberId; })[0];
  if (!member) { showToast('名前を選択してください'); return; }

  App.memberId = member.memberId;
  App.memberName = member.name;
  App.isAdmin = false;
  document.getElementById('member-badge-name').textContent = member.name;
  goToList();
}

/**
 * 共有リンクから大会詳細に直接来た場合に、画面上部の名前選択バーで名前を確定する。
 * 確定後は自分の参加状況を反映するため詳細を取得し直す。
 */
function onConfirmDetailMember() {
  var select = document.getElementById('detail-member-select');
  var memberId = select.value;
  var member = App.members.filter(function (m) { return m.memberId === memberId; })[0];
  if (!member) { showToast('名前を選択してください'); return; }

  App.memberId = member.memberId;
  App.memberName = member.name;
  App.isAdmin = false;
  document.getElementById('member-badge-name').textContent = member.name;
  updateDetailNameBar_();
  refreshTournamentDetail();
}

/**
 * 名前選択とは別の入口。PINが通れば「管理者モード」でチームタブ・参加タブに入り、
 * 代表者かどうかに関わらず全チームの編集・全員の参加登録の取り消しができる
 * （動作確認で入れたテストデータの後片付け用）。
 */
function onEnterAsAdmin() {
  showPinModal().then(function (pin) {
    if (pin === null) return;
    callApi('verifyAdminPin', pin).then(function () {
      sessionStorage.setItem(ADMIN_PIN_KEY, pin);
      App.isAdmin = true;
      App.memberId = null;
      App.memberName = '管理者モード';
      document.getElementById('member-badge-name').textContent = '管理者モード';
      goToList();
    }).catch(function (err) { showToast(err.message); });
  });
}

function onAddMember() {
  showTextPromptModal('あなたの名前を入力してください', '例: 山田太郎').then(function (name) {
    if (name === null || !name.trim()) return;
    addMemberAndSelect_(name.trim(), 'member-select');
  });
}

/**
 * 共有リンクから直接来た場合（詳細画面上部の名前選択バー）用の「名前を追加」。
 */
function onAddMemberForDetail() {
  showTextPromptModal('あなたの名前を入力してください', '例: 山田太郎').then(function (name) {
    if (name === null || !name.trim()) return;
    addMemberAndSelect_(name.trim(), 'detail-member-select');
  });
}

function addMemberAndSelect_(name, selectId) {
  callApi('addMember', name).then(function (member) {
    App.members.push(member);
    App.members.sort(function (a, b) { return a.name.localeCompare(b.name, 'ja'); });

    // ホーム側・詳細画面上部側、両方の選択肢を常に最新に保つ。
    var optionsHtml = memberOptionsHtml_();
    document.getElementById('member-select').innerHTML = optionsHtml;
    document.getElementById('detail-member-select').innerHTML = optionsHtml;
    document.getElementById(selectId).value = member.memberId;

    showToast('追加しました');
  }).catch(function (err) { showToast(err.message); });
}

// ---------- 大会一覧 ----------

function statusBadgeHtml_(effectiveStatus) {
  var cls = effectiveStatus === '募集中' ? 'badge-open' : (effectiveStatus === '締切' ? 'badge-closed' : 'badge-finished');
  return '<span class="badge ' + cls + '">' + escapeHtml_(effectiveStatus) + '</span>';
}

function myAttendanceBadgeHtml_(myStatus) {
  var label = myStatus === '参加' ? '参加' : (myStatus === '不参加' ? '不参加' : '未定');
  var cls = myStatus === '参加' ? 'badge-open' : (myStatus === '不参加' ? 'badge-finished' : 'badge-closed');
  return '<span class="badge ' + cls + '">あなた: ' + label + '</span>';
}

function tournamentCardHtml_(t) {
  return '' +
    '<div class="card tournament-card" data-id="' + escapeHtml_(t.tournamentId) + '">' +
      '<div class="badge-row">' +
        statusBadgeHtml_(t.effectiveStatus) +
        '<span class="deadline-inline">締切: ' + formatDateTime_(t.registrationDeadline) + '</span>' +
        myAttendanceBadgeHtml_(t.myAttendanceStatus) +
      '</div>' +
      '<h3>' + escapeHtml_(t.name) + '</h3>' +
      '<div class="meta">' +
        '開催日: ' + formatDateRange_(t.eventDate, t.eventEndDate) + '<br>' +
        '開催場所: ' + escapeHtml_(t.venue) +
      '</div>' +
      '<div class="meta" style="margin-top:6px">' +
        '参加 ' + t.attendingCount + '人（チーム決定 ' + t.assignedCount + '人 / 未定 ' + t.unassignedCount + '人）' +
      '</div>' +
    '</div>';
}

var listRequestSeq_ = 0;

function refreshTournamentList() {
  var includePast = document.getElementById('include-past-toggle').checked;
  var container = document.getElementById('tournament-list');
  container.innerHTML = '<div class="empty-state">読み込み中...</div>';
  var seq = ++listRequestSeq_;

  callApi('listTournaments', includePast, App.memberId).then(function (tournaments) {
    if (seq !== listRequestSeq_) return;
    if (tournaments.length === 0) {
      container.innerHTML = '<div class="empty-state">大会がありません</div>';
      return;
    }
    container.innerHTML = tournaments.map(tournamentCardHtml_).join('');
    container.querySelectorAll('.tournament-card').forEach(function (card) {
      card.addEventListener('click', function () { goToDetail(card.dataset.id); });
    });
  }).catch(function (err) {
    if (seq !== listRequestSeq_) return;
    container.innerHTML = '<div class="empty-state">読み込みに失敗しました</div>';
    showToast(err.message);
  });
}

// ---------- 大会詳細（3タブ） ----------

// 共有リンクから開いた直後の「名前未確定」状態の取得と、名前確定直後の取得が
// ほぼ同時に走ることがあり、ネットワークの状況次第では前者が後者より遅れて
// 返ってくることがある。番号を振って、一番最後に呼んだ分の応答だけ反映することで、
// 古い（未確定時点の）応答が新しい応答を上書きしてしまうのを防ぐ。
var detailRequestSeq_ = 0;

function refreshTournamentDetail() {
  document.getElementById('detail-title').textContent = '読み込み中...';
  var seq = ++detailRequestSeq_;
  callApi('getTournamentDetail', App.tournamentId, App.memberId).then(function (data) {
    if (seq !== detailRequestSeq_) return;
    applyTournamentDetail_(data);
  }).catch(function (err) {
    if (seq !== detailRequestSeq_) return;
    showToast(err.message);
    goToList();
  });
}

/**
 * サーバーからの大会詳細データを画面に反映する。
 * 参加/チーム操作の応答にはこの詳細データが直接含まれているため、
 * ミューテーション後に別途 getTournamentDetail を呼び直す（＝サーバー往復を2回にする）必要がない。
 */
function applyTournamentDetail_(data) {
  App.detail = data;
  document.getElementById('detail-title').textContent = data.tournament.name;
  renderParticipationTab(data);
  renderTeamsTab(data);
  renderInfoTab(data);
}

function myTeam_(data) {
  for (var i = 0; i < data.teams.length; i++) {
    var t = data.teams[i];
    if (t.members.some(function (m) { return m.memberId === App.memberId; })) return t;
  }
  return null;
}

// --- 参加タブ ---

function tournamentSummaryCardHtml_(t) {
  var rows = [
    ['開催日', formatDateRange_(t.eventDate, t.eventEndDate)],
    ['募集締切', formatDateTime_(t.registrationDeadline)],
    ['開催場所', escapeHtml_(t.venue)]
  ];
  return '<div class="card">' +
    statusBadgeHtml_(t.effectiveStatus) +
    rows.map(function (r) { return '<div class="info-row"><div class="label">' + r[0] + '</div><div class="value">' + r[1] + '</div></div>'; }).join('') +
    '</div>';
}

/**
 * 参加者チップ1枚分。管理者モードのときだけ削除（✕）ボタンを付ける
 * （その人の参加登録を強制的に未定へ戻す）。
 */
function attendeeChipHtml_(a) {
  var adminBtn = App.isAdmin
    ? '<button class="chip-remove admin-clear-attendance-btn" data-member="' + escapeHtml_(a.memberId) + '">✕</button>'
    : '';
  return '<span class="chip">' + escapeHtml_(a.name) + adminBtn + '</span>';
}

function renderParticipationTab(data) {
  var pane = document.getElementById('tab-participation');

  var selfSection = '';
  if (!App.isAdmin) {
    var isYes = data.myAttendanceStatus === '参加';
    var isNo = data.myAttendanceStatus === '不参加';
    var isNone = !data.myAttendanceStatus;
    selfSection = '' +
      '<div class="card">' +
        '<div class="field-label">あなたの参加登録</div>' +
        '<div class="attend-toggle">' +
          '<button class="btn ' + (isYes ? 'btn-selected-yes' : 'btn-outline') + '" id="attend-yes-btn">参加</button>' +
          '<button class="btn ' + (isNo ? 'btn-selected-no' : 'btn-outline') + '" id="attend-no-btn">不参加</button>' +
        '</div>' +
        '<button class="btn btn-text btn-block" id="attend-none-btn" ' + (isNone ? 'disabled' : '') + '>未定に戻す</button>' +
      '</div>';
  }

  var html = '' +
    tournamentSummaryCardHtml_(data.tournament) +
    selfSection +
    '<div class="card">' +
      '<div class="field-label">未所属の参加者</div>' +
      (data.unassignedAttendees.length === 0
        ? '<div class="empty-state">いません</div>'
        : '<div class="chip-row">' + data.unassignedAttendees.map(attendeeChipHtml_).join('') + '</div>') +
    '</div>' +
    '<div class="card">' +
      '<div class="field-label">不参加</div>' +
      (data.notAttendingMembers.length === 0
        ? '<div class="empty-state">いません</div>'
        : '<div class="chip-row">' + data.notAttendingMembers.map(attendeeChipHtml_).join('') + '</div>') +
    '</div>';

  pane.innerHTML = html;

  if (!App.isAdmin) {
    document.getElementById('attend-yes-btn').addEventListener('click', function () { setAttendance_('参加'); });
    document.getElementById('attend-no-btn').addEventListener('click', function () { setAttendance_('不参加'); });
    document.getElementById('attend-none-btn').addEventListener('click', clearAttendance_);
  }

  pane.querySelectorAll('.admin-clear-attendance-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { onAdminClearAttendance(btn.dataset.member); });
  });
}

/**
 * 参加/不参加ボタンだけでなく、未所属・不参加の一覧もサーバー応答を待たずに
 * その場で更新する。不参加に変更した場合はチーム所属からも外れる
 * （サーバー側の実際の挙動と一致させる）。失敗時は元のデータに戻す。
 */
function optimisticSetAttendance_(data, memberId, name, status) {
  var newUnassigned = data.unassignedAttendees.filter(function (a) { return a.memberId !== memberId; });
  var newNotAttending = data.notAttendingMembers.filter(function (a) { return a.memberId !== memberId; });
  var newTeams = data.teams;

  if (status === '不参加') {
    newTeams = data.teams
      .map(function (t) {
        var newMembers = t.members.filter(function (m) { return m.memberId !== memberId; });
        return newMembers.length === t.members.length
          ? t
          : Object.assign({}, t, { members: newMembers, isFull: newMembers.length >= data.tournament.maxTeamSize });
      })
      .filter(function (t) { return t.members.length > 0; });
    newNotAttending = newNotAttending.concat([{ memberId: memberId, name: name }]);
  } else {
    var onATeam = newTeams.some(function (t) { return t.members.some(function (m) { return m.memberId === memberId; }); });
    if (!onATeam) newUnassigned = newUnassigned.concat([{ memberId: memberId, name: name }]);
  }

  return Object.assign({}, data, {
    myAttendanceStatus: status,
    unassignedAttendees: newUnassigned,
    notAttendingMembers: newNotAttending,
    teams: newTeams
  });
}

function setAttendance_(status) {
  var previous = App.detail;
  var optimistic = previous && optimisticSetAttendance_(previous, App.memberId, App.memberName, status);
  if (optimistic) applyTournamentDetail_(optimistic);

  callAdminApi('setAttendance', [App.tournamentId, App.memberId, status]).then(applyTournamentDetail_).catch(function (err) {
    if (optimistic) applyTournamentDetail_(previous);
    if (err.code !== 'CANCELLED') showToast(err.message);
  });
}

/**
 * 参加登録を未定に戻す（＝Attendanceの行を削除）ときの見た目の先読み更新。
 * setAttendanceの「不参加」ケースと同じくチーム所属も外す。
 */
function optimisticClearAttendance_(data, memberId) {
  var newUnassigned = data.unassignedAttendees.filter(function (a) { return a.memberId !== memberId; });
  var newNotAttending = data.notAttendingMembers.filter(function (a) { return a.memberId !== memberId; });
  var newTeams = data.teams
    .map(function (t) {
      var newMembers = t.members.filter(function (m) { return m.memberId !== memberId; });
      return newMembers.length === t.members.length
        ? t
        : Object.assign({}, t, { members: newMembers, isFull: newMembers.length >= data.tournament.maxTeamSize });
    })
    .filter(function (t) { return t.members.length > 0; });

  return Object.assign({}, data, {
    myAttendanceStatus: null,
    unassignedAttendees: newUnassigned,
    notAttendingMembers: newNotAttending,
    teams: newTeams
  });
}

function clearAttendance_() {
  var previous = App.detail;
  var optimistic = previous && optimisticClearAttendance_(previous, App.memberId);
  if (optimistic) applyTournamentDetail_(optimistic);

  callAdminApi('clearAttendance', [App.tournamentId, App.memberId]).then(applyTournamentDetail_).catch(function (err) {
    if (optimistic) applyTournamentDetail_(previous);
    if (err.code !== 'CANCELLED') showToast(err.message);
  });
}

/**
 * 管理者モードで、他の人の参加登録を強制的に未定へ戻す。
 */
function onAdminClearAttendance(targetMemberId) {
  var previous = App.detail;
  var optimistic = previous && optimisticClearAttendance_(previous, targetMemberId);
  if (optimistic) applyTournamentDetail_(optimistic);

  callAdminApi('adminClearAttendance', [App.tournamentId, targetMemberId]).then(applyTournamentDetail_).catch(function (err) {
    if (optimistic) applyTournamentDetail_(previous);
    if (err.code !== 'CANCELLED') showToast(err.message);
  });
}

// --- チームタブ ---

function teamCardHtml_(team, data) {
  var maxSize = data.tournament.maxTeamSize;
  var isOwner = team.ownerMemberId === App.memberId;
  // 管理者モードでは代表者かどうかに関わらず全チームを操作できる（テストデータ整理用）。
  var canManage = isOwner || App.isAdmin;
  var iAmMember = !App.isAdmin && team.members.some(function (m) { return m.memberId === App.memberId; });
  var iHaveTeam = !App.isAdmin && !!myTeam_(data);

  var memberChips = team.members.map(function (m) {
    var isSelf = !App.isAdmin && m.memberId === App.memberId;
    var removable = isSelf || canManage;
    var actionBtn = !removable ? '' :
      '<button class="chip-remove" data-team="' + escapeHtml_(team.teamId) + '" data-member="' + escapeHtml_(m.memberId) + '" data-self="' + (isSelf ? '1' : '0') + '">✕</button>';
    return '<span class="chip">' + escapeHtml_(m.name) + (m.memberId === team.ownerMemberId ? '(代表)' : '') + actionBtn + '</span>';
  }).join('');

  var isConfirmed = team.status === '確定';

  var addControl = '';
  if (canManage && !isConfirmed && !team.isFull && data.unassignedAttendees.length > 0) {
    addControl = '' +
      '<div class="chip-row">' +
        '<select class="input add-member-select" data-team="' + escapeHtml_(team.teamId) + '" style="flex:1">' +
          data.unassignedAttendees.map(function (a) { return '<option value="' + escapeHtml_(a.memberId) + '">' + escapeHtml_(a.name) + '</option>'; }).join('') +
        '</select>' +
        '<button class="btn btn-outline btn-small add-member-btn" data-team="' + escapeHtml_(team.teamId) + '">追加</button>' +
      '</div>';
  }

  var joinBtn = (!App.isAdmin && !iAmMember && !iHaveTeam && !isConfirmed && !team.isFull)
    ? '<button class="btn btn-primary btn-small join-team-btn" data-team="' + escapeHtml_(team.teamId) + '">このチームに参加</button>'
    : '';

  var ownerControls = canManage
    ? '<button class="btn btn-text btn-small rename-team-btn" data-team="' + escapeHtml_(team.teamId) + '">改名</button>' +
      '<button class="btn btn-text btn-small toggle-team-status-btn" data-team="' + escapeHtml_(team.teamId) + '" data-next-status="' + (isConfirmed ? '募集中' : '確定') + '">' +
        (isConfirmed ? '募集中に戻す' : '確定にする') +
      '</button>' +
      '<button class="btn btn-text btn-small delete-team-btn" data-team="' + escapeHtml_(team.teamId) + '">削除</button>'
    : '';

  return '' +
    '<div class="card team-card">' +
      '<div class="team-card-header">' +
        '<h3>' + escapeHtml_(team.name) + '</h3>' +
        '<span class="team-capacity">' + team.members.length + '/' + maxSize + '</span>' +
      '</div>' +
      '<span class="badge ' + (isConfirmed ? 'badge-finished' : 'badge-open') + '">' + escapeHtml_(team.status) + '</span>' +
      '<div class="chip-row">' + memberChips + '</div>' +
      addControl +
      joinBtn +
      ownerControls +
    '</div>';
}

function renderTeamsTab(data) {
  var pane = document.getElementById('tab-teams');

  // ボタンは常に押せる状態にし、参加登録なし／既に他チーム所属などの判定は
  // サーバー側のバリデーションに任せて、押したときに理由をメッセージで返す。
  // 管理者モードは自分自身のチーム作成・参加をしないので、その導線は出さない。
  var createBtn = App.isAdmin ? '' : '<button class="btn btn-primary btn-block" id="create-team-btn">＋ チームを作成</button>';
  var html = '' +
    createBtn +
    (data.teams.length === 0
      ? '<div class="empty-state">まだチームがありません</div>'
      : '<div class="card-grid">' + data.teams.map(function (t) { return teamCardHtml_(t, data); }).join('') + '</div>');

  pane.innerHTML = html;

  if (!App.isAdmin) {
    document.getElementById('create-team-btn').addEventListener('click', onCreateTeam);
  }
  pane.querySelectorAll('.join-team-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { onJoinTeam(btn.dataset.team); });
  });
  pane.querySelectorAll('.chip-remove').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.dataset.self === '1') onLeaveTeam(btn.dataset.team);
      else onRemoveMember(btn.dataset.team, btn.dataset.member);
    });
  });
  pane.querySelectorAll('.add-member-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var select = pane.querySelector('.add-member-select[data-team="' + btn.dataset.team + '"]');
      if (select && select.value) onJoinTeam(btn.dataset.team, select.value);
    });
  });
  pane.querySelectorAll('.rename-team-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { onRenameTeam(btn.dataset.team); });
  });
  pane.querySelectorAll('.toggle-team-status-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { onToggleTeamStatus(btn.dataset.team, btn.dataset.nextStatus); });
  });
  pane.querySelectorAll('.delete-team-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { onDeleteTeam(btn.dataset.team); });
  });
}

function onToggleTeamStatus(teamId, nextStatus) {
  callAdminApi('setTeamStatus', [App.tournamentId, teamId, App.memberId, nextStatus]).then(applyTournamentDetail_)
    .catch(function (err) { if (err.code !== 'CANCELLED') showToast(err.message); });
}

function onCreateTeam() {
  // チーム名は未定のまま作成できる（空欄でOK、後から改名できる）。
  // キャンセルのときだけ作成を中止する。
  showTextPromptModal('チーム名を入力してください（未定なら空欄のままでOK）', '例: チーム○○').then(function (name) {
    if (name === null) return;
    callAdminApi('createTeam', [App.tournamentId, App.memberId, name.trim()]).then(applyTournamentDetail_)
      .catch(function (err) { if (err.code !== 'CANCELLED') showToast(err.message); });
  });
}

/**
 * 参加/離脱/削除の「見た目の反応」をサーバー応答を待たずに即座に出すための
 * ローカルでの先読み更新。実際のシートの状態はサーバー側のロック内バリデーションが
 * 唯一の正であり、これはあくまで体感速度のための仮表示。失敗時は必ず元の状態に戻す。
 */
function optimisticAddMemberToTeam_(data, memberId, teamId) {
  var member = data.unassignedAttendees.filter(function (a) { return a.memberId === memberId; })[0];
  if (!member) return null;

  var newTeams = data.teams.map(function (t) {
    if (t.teamId !== teamId) return t;
    var newMembers = t.members.concat([member]);
    return Object.assign({}, t, { members: newMembers, isFull: newMembers.length >= data.tournament.maxTeamSize });
  });
  var newUnassigned = data.unassignedAttendees.filter(function (a) { return a.memberId !== memberId; });

  return Object.assign({}, data, { unassignedAttendees: newUnassigned, teams: newTeams });
}

function optimisticRemoveMemberFromTeam_(data, memberId, teamId) {
  var team = data.teams.filter(function (t) { return t.teamId === teamId; })[0];
  if (!team) return null;
  var member = team.members.filter(function (m) { return m.memberId === memberId; })[0];
  if (!member) return null;

  var newMembers = team.members.filter(function (m) { return m.memberId !== memberId; });
  var newTeams = newMembers.length === 0
    ? data.teams.filter(function (t) { return t.teamId !== teamId; })
    : data.teams.map(function (t) {
        if (t.teamId !== teamId) return t;
        return Object.assign({}, t, { members: newMembers, isFull: newMembers.length >= data.tournament.maxTeamSize });
      });
  var newUnassigned = data.unassignedAttendees.concat([member]);

  return Object.assign({}, data, { unassignedAttendees: newUnassigned, teams: newTeams });
}

function onJoinTeam(teamId, targetMemberId) {
  var memberId = targetMemberId || App.memberId;
  var previous = App.detail;
  var optimistic = previous && optimisticAddMemberToTeam_(previous, memberId, teamId);
  if (optimistic) applyTournamentDetail_(optimistic);

  callAdminApi('joinTeam', [App.tournamentId, teamId, memberId, App.memberId]).then(applyTournamentDetail_)
    .catch(function (err) {
      if (optimistic) applyTournamentDetail_(previous);
      if (err.code !== 'CANCELLED') showToast(err.message);
    });
}

function onLeaveTeam(teamId) {
  var previous = App.detail;
  var optimistic = previous && optimisticRemoveMemberFromTeam_(previous, App.memberId, teamId);
  if (optimistic) applyTournamentDetail_(optimistic);

  callAdminApi('leaveTeam', [App.tournamentId, teamId, App.memberId]).then(applyTournamentDetail_)
    .catch(function (err) {
      if (optimistic) applyTournamentDetail_(previous);
      if (err.code !== 'CANCELLED') showToast(err.message);
    });
}

function onRemoveMember(teamId, targetMemberId) {
  var previous = App.detail;
  var optimistic = previous && optimisticRemoveMemberFromTeam_(previous, targetMemberId, teamId);
  if (optimistic) applyTournamentDetail_(optimistic);

  callAdminApi('removeMember', [App.tournamentId, teamId, targetMemberId, App.memberId]).then(applyTournamentDetail_)
    .catch(function (err) {
      if (optimistic) applyTournamentDetail_(previous);
      if (err.code !== 'CANCELLED') showToast(err.message);
    });
}

function onRenameTeam(teamId) {
  showTextPromptModal('新しいチーム名を入力してください').then(function (newName) {
    if (!newName || !newName.trim()) return;
    callAdminApi('renameTeam', [App.tournamentId, teamId, App.memberId, newName.trim()]).then(applyTournamentDetail_)
      .catch(function (err) { if (err.code !== 'CANCELLED') showToast(err.message); });
  });
}

function onDeleteTeam(teamId) {
  showConfirmModal('このチームを削除しますか？所属メンバーは未所属に戻ります。').then(function (confirmed) {
    if (!confirmed) return;
    callAdminApi('deleteTeam', [App.tournamentId, teamId, App.memberId]).then(applyTournamentDetail_)
      .catch(function (err) { if (err.code !== 'CANCELLED') showToast(err.message); });
  });
}

// --- 情報タブ ---

function renderInfoTab(data) {
  var pane = document.getElementById('tab-info');
  var t = data.tournament;
  var rows = [
    ['大会名', escapeHtml_(t.name)],
    ['開催日', formatDateRange_(t.eventDate, t.eventEndDate)],
    ['エントリー開始日時', t.entryStartDate ? formatDateTime_(t.entryStartDate) : '未定'],
    ['募集締切', formatDateTime_(t.registrationDeadline)],
    ['開催場所', escapeHtml_(t.venue)],
    ['最大人数', t.maxTeamSize + '人'],
    ['ステータス', escapeHtml_(t.effectiveStatus)],
    ['大会URL', t.url ? '<a href="' + escapeHtml_(t.url) + '" target="_blank" rel="noopener">' + escapeHtml_(t.url) + '</a>' : '-'],
    ['メモ', escapeHtml_(t.memo) || '-']
  ];

  var statuses = ['募集中', '締切', '終了'];

  pane.innerHTML = '' +
    '<div class="card">' +
      '<div class="field-label">大会への招待</div>' +
      '<button class="btn btn-primary btn-block" id="share-tournament-btn">🔗 共有リンクをコピー（LINEなどに貼れます）</button>' +
    '</div>' +
    '<div class="card">' +
      rows.map(function (r) { return '<div class="info-row"><div class="label">' + r[0] + '</div><div class="value">' + r[1] + '</div></div>'; }).join('') +
      '<button class="btn btn-outline btn-block" id="edit-tournament-btn">編集</button>' +
    '</div>' +
    '<div class="card">' +
      '<div class="field-label">ステータスを変更（管理者PINが必要です）</div>' +
      '<div class="attend-toggle">' +
        statuses.map(function (s) {
          return '<button class="btn ' + (t.status === s ? 'btn-primary' : 'btn-outline') + ' set-status-btn" data-status="' + s + '">' + s + '</button>';
        }).join('') +
      '</div>' +
    '</div>';

  document.getElementById('edit-tournament-btn').addEventListener('click', function () {
    goToTournamentForm(App.tournamentId);
  });
  document.getElementById('share-tournament-btn').addEventListener('click', function () {
    onShareTournament(App.tournamentId);
  });
  pane.querySelectorAll('.set-status-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { onSetTournamentStatus(btn.dataset.status); });
  });
}

function onSetTournamentStatus(status) {
  callAdminApi('setTournamentStatus', [App.tournamentId, status, App.memberId]).then(applyTournamentDetail_)
    .catch(function (err) { if (err.code !== 'CANCELLED') showToast(err.message); });
}

/**
 * 大会ごとの共有リンクを取得し、大会名＋案内文＋リンクをまとめたテキストを
 * 可能ならクリップボードにコピーする。失敗する環境（一部のアプリ内ブラウザ等）では
 * テキストを表示するモーダルを出し、そちらのコピー操作に任せる。
 */
function onShareTournament(tournamentId) {
  callApi('getShareUrl', tournamentId).then(function (data) {
    var shareText = data.name + '\n下記リンクから参加登録・チーム編成をお願いします\n' + data.url;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareText).then(function () {
        showToast('コピーしました');
      }).catch(function () {
        showShareModal_(shareText);
      });
    } else {
      showShareModal_(shareText);
    }
  }).catch(function (err) { showToast(err.message); });
}

// ---------- 大会作成・編集フォーム ----------

function fillTournamentForm(tournamentId) {
  document.getElementById('form-title').textContent = tournamentId ? '大会を編集' : '大会を作成';
  document.getElementById('form-delete-btn').classList.toggle('hidden', !tournamentId);

  if (tournamentId && App.detail && App.detail.tournament.tournamentId === tournamentId) {
    var t = App.detail.tournament;
    document.getElementById('form-name').value = t.name || '';
    document.getElementById('form-event-date').value = toDateInputValue_(t.eventDate);
    document.getElementById('form-event-end-date').value = toDateInputValue_(t.eventEndDate);
    document.getElementById('form-entry-start').value = toDateTimeInputValue_(t.entryStartDate);
    document.getElementById('form-deadline').value = toDateTimeInputValue_(t.registrationDeadline);
    document.getElementById('form-venue').value = t.venue || '';
    document.getElementById('form-max-team-size').value = t.maxTeamSize;
    document.getElementById('form-url').value = t.url || '';
    document.getElementById('form-memo').value = t.memo || '';
  } else {
    document.getElementById('form-name').value = '';
    document.getElementById('form-event-date').value = '';
    document.getElementById('form-event-end-date').value = '';
    document.getElementById('form-entry-start').value = '';
    document.getElementById('form-deadline').value = '';
    document.getElementById('form-venue').value = '';
    document.getElementById('form-max-team-size').value = '4';
    document.getElementById('form-url').value = '';
    document.getElementById('form-memo').value = '';
  }
}

function toDateInputValue_(value) {
  if (!value) return '';
  var d = new Date(value);
  if (isNaN(d.getTime())) return '';
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function toDateTimeInputValue_(value) {
  if (!value) return '';
  var d = new Date(value);
  if (isNaN(d.getTime())) return '';
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return toDateInputValue_(value) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function onSubmitTournamentForm() {
  var fields = {
    name: document.getElementById('form-name').value.trim(),
    eventDate: document.getElementById('form-event-date').value,
    eventEndDate: document.getElementById('form-event-end-date').value,
    entryStartDate: document.getElementById('form-entry-start').value,
    venue: document.getElementById('form-venue').value.trim(),
    registrationDeadline: document.getElementById('form-deadline').value,
    maxTeamSize: Number(document.getElementById('form-max-team-size').value),
    url: document.getElementById('form-url').value.trim(),
    memo: document.getElementById('form-memo').value.trim()
  };

  var fnName = App.formTournamentId ? 'updateTournament' : 'createTournament';
  var args = App.formTournamentId ? [App.formTournamentId, fields] : [fields];

  callAdminApi(fnName, args).then(function () {
    showToast('保存しました');
    if (App.formTournamentId) goToDetail(App.formTournamentId); else goToList();
  }).catch(function (err) { if (err.code !== 'CANCELLED') showToast(err.message); });
}

function onDeleteTournament() {
  showConfirmModal('この大会を削除しますか？参加登録・チーム情報も全て削除されます。').then(function (confirmed) {
    if (!confirmed) return;
    callAdminApi('deleteTournament', [App.formTournamentId]).then(function () {
      showToast('削除しました');
      goToList();
    }).catch(function (err) { if (err.code !== 'CANCELLED') showToast(err.message); });
  });
}
