/** iPhone Safari tam ekranı desteklemez — Ana Ekrana Ekle yönlendirmesi */
export function IosTip({ onClose }: { onClose: () => void }) {
  return (
    <div className="ios-tip" onPointerDown={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="ios-card">
        <h3>iPhone'da tam ekran</h3>
        <p>Safari, oyunları doğrudan tam ekran açmaya izin vermiyor. Uygulama gibi tam ekran oynamak için:</p>
        <ol>
          <li>Alttaki <b>Paylaş</b> butonuna dokun <span className="share">⎋</span></li>
          <li><b>Ana Ekrana Ekle</b>'yi seç</li>
          <li>Ana ekrandaki <b>Mimic Ward</b> ikonundan aç</li>
        </ol>
        <small>Kapatmak için dokun</small>
      </div>
    </div>
  );
}
