import Toybox.Application;
import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

class SoulGolfApp extends Application.AppBase {
    private var _view;

    function initialize() {
        AppBase.initialize();
        _view = new HoleMapView();
    }

    function getInitialView() {
        return [_view];
    }

    function onStart(state) {
        Communications.registerForPhoneAppMessages(method(:onPhoneMessage));
    }

    function onPhoneMessage(message as Communications.PhoneAppMessage) as Void {
        _view.receive(message.data);
    }
}

class HoleMapView extends WatchUi.View {
    private var _hole as Dictionary or Null = null;
    private var _timer = new Timer.Timer();

    function initialize() {
        View.initialize();
    }

    function receive(data) {
        if (!(data instanceof Dictionary) || data["v"] != 1) {
            return;
        }

        if (data["action"] == "clear") {
            _hole = null;
            _timer.stop();
            WatchUi.requestUpdate();
            return;
        }

        var hole = data["hole"];
        var yards = data["yards"];
        var expiresAt = data["expiresAt"];
        var points = data["outline"];
        var now = Time.now().value();
        if (data["action"] != "show" ||
            !(hole instanceof Number) || hole < 1 || hole > 18 ||
            (yards != null && (!(yards instanceof Number) || yards < 1 || yards > 1500)) ||
            !(expiresAt instanceof Number) || expiresAt <= now || expiresAt > now + 21600 ||
            !(points instanceof Array) || points.size() < (data["closed"] == true ? 3 : 2) || points.size() > 48) {
            return;
        }
        for (var i = 0; i < points.size(); i += 1) {
            var point = points[i];
            if (!(point instanceof Array) || point.size() != 2 ||
                !(point[0] instanceof Number) || !(point[1] instanceof Number) ||
                point[0] < 0 || point[0] > 100 || point[1] < 0 || point[1] > 100) {
                return;
            }
        }

        _hole = data;
        _timer.stop();
        _timer.start(method(:expire), (expiresAt - now) * 1000, false);
        WatchUi.requestUpdate();
    }

    function expire() {
        _hole = null;
        WatchUi.requestUpdate();
    }

    function onUpdate(dc) {
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var center = dc.getWidth() / 2;
        if (_hole == null || _hole["expiresAt"] <= Time.now().value()) {
            dc.drawText(center, 75, Graphics.FONT_MEDIUM, "SoulGolf", Graphics.TEXT_JUSTIFY_CENTER);
            dc.drawText(center, 112, Graphics.FONT_SMALL, "Open a hole on iPhone", Graphics.TEXT_JUSTIFY_CENTER);
            return;
        }

        var card = _hole as Dictionary;
        dc.drawText(center, 16, Graphics.FONT_MEDIUM, "Hole " + card["hole"], Graphics.TEXT_JUSTIFY_CENTER);
        dc.setColor(Graphics.COLOR_GREEN, Graphics.COLOR_BLACK);
        var outline = card["outline"] as Array;
        var segments = card["closed"] == true ? outline.size() : outline.size() - 1;
        for (var i = 0; i < segments; i += 1) {
            var a = outline[i] as Array;
            var b = outline[(i + 1) % outline.size()] as Array;
            dc.drawLine(49 + a[0] * 120 / 100, 45 + a[1] * 120 / 100,
                        49 + b[0] * 120 / 100, 45 + b[1] * 120 / 100);
        }
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        if (card["yards"] != null) {
            dc.drawText(center, 165, Graphics.FONT_SMALL, card["yards"] + " yd", Graphics.TEXT_JUSTIFY_CENTER);
        }
        dc.drawText(center, 184, Graphics.FONT_XTINY, "© OpenStreetMap", Graphics.TEXT_JUSTIFY_CENTER);
    }
}
