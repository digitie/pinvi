import ExpoModulesCore
import UIKit

public class PinviPrintModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PinviPrint")
    AsyncFunction("printText") { (title: String, text: String) in
      guard UIPrintInteractionController.isPrintingAvailable,
            let view = self.appContext?.utilities?.currentViewController()?.view else {
        throw NSError(domain: "PinviPrint", code: 1)
      }
      let printer = UIPrintInteractionController.shared
      let info = UIPrintInfo(dictionary: nil)
      info.jobName = title
      info.outputType = .general
      printer.printInfo = info
      let formatter = UISimpleTextPrintFormatter(text: text)
      formatter.font = UIFont.systemFont(ofSize: 12)
      formatter.perPageContentInsets = UIEdgeInsets(top: 32, left: 32, bottom: 32, right: 32)
      printer.printFormatter = formatter
      if !printer.present(from: CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1),
                          in: view, animated: true, completionHandler: nil) {
        throw NSError(domain: "PinviPrint", code: 2)
      }
    }.runOnQueue(.main)
  }
}
