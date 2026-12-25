/**
 * 快速新增打到一半的字：換頁、切換篩選、關掉面板時輸入框會重建，字先留在這裡，回來還在。
 * 只放在記憶體裡，每個視窗各自一份；送出或按 Esc 清空後就沒有了。
 */
class Unsent {
  text = $state("");
  /** 要一起存進備註的（從別的 App 分享過來的網址）；只有手機的新增面板會用到 */
  note = $state("");
}

export const unsent = new Unsent();
