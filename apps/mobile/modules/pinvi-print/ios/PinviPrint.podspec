Pod::Spec.new do |s|
  s.name = 'PinviPrint'
  s.version = '1.0.0'
  s.summary = 'Pinvi itinerary printing'
  s.license = 'GPL-3.0-or-later'
  s.author = 'Pinvi'
  s.homepage = 'https://github.com/digitie/pinvi'
  s.source = { git: 'https://github.com/digitie/pinvi.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
