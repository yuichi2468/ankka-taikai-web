// GASバックエンド（/exec）のURL。デプロイし直した場合はここを更新すること。
var API_BASE_URL = 'https://script.google.com/macros/s/AKfycbzDkwr_1Qh-F4BnSmJirUZA3zQqyA6Qd-SZtk7mzICD9GKjVW-GsDB_WeXf9Eich-6x/exec';

var ADMIN_PIN_KEY = 'molkky_admin_pin';

function showToast(message) {
  var toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(function () { toast.classList.add('hidden'); }, 3000);
}

/**
 * サーバー（GASのdoPost）を fetch で呼ぶ。
 * サーバー側は必ず {ok, data} / {ok:false, error} を返す規約なので、
 * ok:false のときは reject して呼び出し側で一律 .catch できるようにする。
 *
 * Content-Type は text/plain で送る。application/json にすると
 * ブラウザがCORSプリフライト(OPTIONS)を送り、GAS側はそれに応答できず失敗するため。
 * ボディの中身自体はJSON文字列のままでよい（e.postData.contents側でJSON.parseする）。
 */
function callApi(fnName) {
  var args = Array.prototype.slice.call(arguments, 1);

  return fetch(API_BASE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ fn: fnName, args: args })
  }).then(function (response) {
    return response.json();
  }, function (networkErr) {
    console.error('callApi: network failure for "' + fnName + '"', networkErr);
    return Promise.reject({ code: 'TRANSPORT', message: '通信エラーが発生しました' });
  }).then(function (res) {
    if (res && res.ok) {
      return res.data;
    }
    // 想定外の応答形状。原因調査用にブラウザのコンソールへ生データを残す。
    console.error('callApi: unexpected response for "' + fnName + '"', res);
    return Promise.reject((res && res.error) || { code: 'INTERNAL', message: '不明なエラーが発生しました' });
  });
}

function showPinModal() {
  var modal = document.getElementById('pin-modal');
  var input = document.getElementById('pin-input');
  var submitBtn = document.getElementById('pin-submit');
  var cancelBtn = document.getElementById('pin-cancel');

  input.value = '';
  modal.classList.remove('hidden');
  setTimeout(function () { input.focus(); }, 0);

  return new Promise(function (resolve) {
    function cleanup(value) {
      modal.classList.add('hidden');
      submitBtn.removeEventListener('click', onSubmit);
      cancelBtn.removeEventListener('click', onCancel);
      input.removeEventListener('keydown', onKeydown);
      resolve(value);
    }
    function onSubmit() { cleanup(input.value); }
    function onCancel() { cleanup(null); }
    function onKeydown(e) { if (e.key === 'Enter') onSubmit(); }

    submitBtn.addEventListener('click', onSubmit);
    cancelBtn.addEventListener('click', onCancel);
    input.addEventListener('keydown', onKeydown);
  });
}

/**
 * window.prompt の代替。LINEアプリ内ブラウザ等、一部のWebViewでは
 * window.prompt/window.confirm がブロックされ何も起こらないため、
 * 自前のHTMLモーダルで代用する。
 * キャンセル時は null、入力時は入力文字列（空文字含む）を resolve する。
 */
function showTextPromptModal(title, placeholder, defaultValue) {
  var modal = document.getElementById('prompt-modal');
  var titleEl = document.getElementById('prompt-modal-title');
  var input = document.getElementById('prompt-input');
  var submitBtn = document.getElementById('prompt-submit');
  var cancelBtn = document.getElementById('prompt-cancel');

  titleEl.textContent = title || '入力してください';
  input.placeholder = placeholder || '';
  input.value = defaultValue || '';
  modal.classList.remove('hidden');
  setTimeout(function () { input.focus(); }, 0);

  return new Promise(function (resolve) {
    function cleanup(value) {
      modal.classList.add('hidden');
      submitBtn.removeEventListener('click', onSubmit);
      cancelBtn.removeEventListener('click', onCancel);
      input.removeEventListener('keydown', onKeydown);
      resolve(value);
    }
    function onSubmit() { cleanup(input.value); }
    function onCancel() { cleanup(null); }
    function onKeydown(e) { if (e.key === 'Enter') onSubmit(); }

    submitBtn.addEventListener('click', onSubmit);
    cancelBtn.addEventListener('click', onCancel);
    input.addEventListener('keydown', onKeydown);
  });
}

/**
 * window.confirm の代替。true/false を resolve する。
 */
function showConfirmModal(message) {
  var modal = document.getElementById('confirm-modal');
  var messageEl = document.getElementById('confirm-modal-message');
  var okBtn = document.getElementById('confirm-ok');
  var cancelBtn = document.getElementById('confirm-cancel');

  messageEl.textContent = message || '';
  modal.classList.remove('hidden');

  return new Promise(function (resolve) {
    function cleanup(value) {
      modal.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      resolve(value);
    }
    function onOk() { cleanup(true); }
    function onCancel() { cleanup(false); }

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
  });
}

/**
 * 大会名＋案内文＋リンクをまとめた複数行のテキストを表示し、コピーできるようにする。
 * textarea を使うことで、改行を含んだテキストでも見た目と手動コピーの両方が崩れない。
 */
function showShareModal_(text) {
  var modal = document.getElementById('share-modal');
  var textarea = document.getElementById('share-textarea');
  var closeBtn = document.getElementById('share-modal-close');
  var copyBtn = document.getElementById('share-modal-copy');

  textarea.value = text;
  modal.classList.remove('hidden');
  setTimeout(function () { textarea.focus(); textarea.select(); }, 0);

  function copyToClipboard() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    textarea.focus();
    textarea.select();
    if (document.execCommand('copy')) return Promise.resolve();
    return Promise.reject(new Error('copy not supported'));
  }

  function onCopy() {
    copyToClipboard().then(function () {
      showToast('コピーしました');
    }).catch(function () {
      textarea.focus();
      textarea.select();
      showToast('自動コピーできませんでした。選択されているので手動でコピーしてください');
    });
  }
  function onClose() { cleanup(); }
  function cleanup() {
    modal.classList.add('hidden');
    copyBtn.removeEventListener('click', onCopy);
    closeBtn.removeEventListener('click', onClose);
  }

  copyBtn.addEventListener('click', onCopy);
  closeBtn.addEventListener('click', onClose);
}

/**
 * 管理者PINが必要かもしれないサーバー関数を呼ぶ。
 * fnName の最後の引数は pin を受け取る前提。
 * - sessionStorage にキャッシュ済みのPINがあればまず黙って使う
 * - サーバーが INVALID_PIN を返したときだけモーダルを出し、
 *   入力されたPINで一度だけ再試行する（タブを閉じるまでは再入力不要にする）
 */
function callAdminApi(fnName, args) {
  var cachedPin = sessionStorage.getItem(ADMIN_PIN_KEY) || '';
  return callApi.apply(null, [fnName].concat(args, [cachedPin])).catch(function (err) {
    if (!err || err.code !== 'INVALID_PIN') return Promise.reject(err);

    return showPinModal().then(function (enteredPin) {
      if (enteredPin === null) return Promise.reject({ code: 'CANCELLED', message: 'キャンセルしました' });

      return callApi.apply(null, [fnName].concat(args, [enteredPin])).then(function (data) {
        sessionStorage.setItem(ADMIN_PIN_KEY, enteredPin);
        return data;
      }, function (err2) {
        if (err2 && err2.code === 'INVALID_PIN') {
          sessionStorage.removeItem(ADMIN_PIN_KEY);
        }
        return Promise.reject(err2);
      });
    });
  });
}
